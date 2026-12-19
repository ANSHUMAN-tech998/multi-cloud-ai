"""
Database Synchronization Service for Multi-Cloud-AI.

Synchronizes relational tables from AWS RDS PostgreSQL to Azure Database for PostgreSQL Flexible Server.

Core Safety Guarantees:
1. Active Writer Guard: NEVER runs AWS-to-Azure sync if Azure is the active writer.
2. Distributed Lock: Uses PostgreSQL advisory locks + cluster_coordination lease to prevent concurrent runs.
3. Foreign-Key Integrity: Syncs tables in strict topological dependency order.
4. Idempotent Batched Upserts: Uses psycopg2 execute_values with ON CONFLICT (pk) DO UPDATE.
5. Preserves Azure-Only Data: Never issues DELETE statements; preserves Azure-generated records (ID >= 1,000,000,000).
6. Handles JSON/JSONB: Wraps dict/list columns in psycopg2.extras.Json.
7. Audit History: Fully logs start, completion, row counts per table, duration, and errors in database_sync_history.
"""

import time
import logging
from typing import Dict, Any, Optional, Tuple, List
from psycopg2 import sql
from psycopg2.extras import Json, execute_values
from sqlalchemy import inspect
from sqlalchemy.engine import Engine

from app.services.cluster_coordinator import coordinator, WriterRole

logger = logging.getLogger("app.database_sync")

TABLE_ORDER = [
    "users", "cloud_regions", "applications", "instances",
    "transaction_journal", "migration_events", "alerts",
    "metrics", "predictions", "migration_steps",
    "ai_reports", "latest_organic_metrics",
]

BATCH_SIZE = 500


def validate_schema(aws_engine: Engine, azure_engine: Engine) -> None:
    """
    Validates that all 12 tables exist with matching columns and primary keys on both databases.
    """
    a = inspect(aws_engine)
    b = inspect(azure_engine)

    for table in TABLE_ORDER:
        ac = {c["name"]: str(c["type"]) for c in a.get_columns(table)}
        bc = {c["name"]: str(c["type"]) for c in b.get_columns(table)}

        if ac != bc:
            if set(ac) != set(bc):
                raise RuntimeError(f"Column mismatch in table '{table}': AWS={set(ac)}, Azure={set(bc)}")
            raise RuntimeError(f"Column type/order mismatch in table '{table}'")

        apk = a.get_pk_constraint(table)["constrained_columns"]
        bpk = b.get_pk_constraint(table)["constrained_columns"]

        if apk != bpk or len(apk) != 1:
            raise RuntimeError(f"Primary key mismatch in table '{table}': AWS={apk}, Azure={bpk}")

    logger.debug("Schema validation passed for all 12 tables.")


def make_upsert_query(table: str, columns: List[str], pk: str, json_columns: set) -> sql.Composed:
    """
    Builds an idempotent upsert SQL statement:
    INSERT INTO {table} ({cols}) VALUES %s
    ON CONFLICT ({pk}) DO UPDATE SET col = EXCLUDED.col
    WHERE table.col IS DISTINCT FROM EXCLUDED.col
    """
    updates = [c for c in columns if c != pk]

    query = sql.SQL("INSERT INTO {} ({}) VALUES %s ON CONFLICT ({}) ").format(
        sql.Identifier(table),
        sql.SQL(", ").join(map(sql.Identifier, columns)),
        sql.Identifier(pk),
    )

    if not updates:
        return query + sql.SQL("DO NOTHING")

    assignments = sql.SQL(", ").join(
        sql.SQL("{} = EXCLUDED.{}").format(sql.Identifier(c), sql.Identifier(c))
        for c in updates
    )

    differences = []
    for c in updates:
        if c in json_columns:
            differences.append(
                sql.SQL("{}.{}::text IS DISTINCT FROM EXCLUDED.{}::text").format(
                    sql.Identifier(table), sql.Identifier(c), sql.Identifier(c)
                )
            )
        else:
            differences.append(
                sql.SQL("{}.{} IS DISTINCT FROM EXCLUDED.{}").format(
                    sql.Identifier(table), sql.Identifier(c), sql.Identifier(c)
                )
            )

    return query + sql.SQL("DO UPDATE SET {} WHERE ({})").format(
        assignments, sql.SQL(" OR ").join(differences)
    )


def execute_sync_aws_to_azure(
    aws_engine: Engine,
    azure_engine: Engine,
    apply_changes: bool = True,
    triggered_by: str = "scheduler"
) -> Dict[str, Any]:
    """
    Performs full idempotent replication from AWS RDS to Azure PostgreSQL.
    Enforces active writer guard, distributed lock, and transaction safety.
    """
    start_time = time.time()
    logger.info(f"[SYNC START] AWS -> Azure sync initiated (triggered by: {triggered_by}, apply: {apply_changes}).")

    # 1. Strict Writer Guard
    active_writer = coordinator.get_active_writer()
    if active_writer != WriterRole.AWS:
        msg = f"Sync aborted: Active writer is {active_writer.upper()}, not AWS. Never overwrite Azure while it is active."
        logger.warning(f"[SYNC GUARD] {msg}")
        return {
            "status": "skipped",
            "reason": msg,
            "active_writer": active_writer,
            "rows_processed": 0
        }

    # 2. Acquire Distributed Lock
    acquired = coordinator.acquire_sync_lock(lease_seconds=180)
    if not acquired:
        msg = "Sync skipped: Another synchronization job holds the active distributed lease."
        logger.info(f"[SYNC LOCK] {msg}")
        return {
            "status": "skipped",
            "reason": msg,
            "active_writer": active_writer,
            "rows_processed": 0
        }

    history_id = coordinator.record_sync_start(direction="aws_to_azure", triggered_by=triggered_by)

    source_conn = None
    target_conn = None
    total_processed = 0
    table_stats: Dict[str, int] = {}

    try:
        validate_schema(aws_engine, azure_engine)

        source_conn = aws_engine.raw_connection()
        target_conn = azure_engine.raw_connection()

        source_conn.set_session(
            isolation_level="REPEATABLE READ",
            readonly=True,
            autocommit=False,
        )

        source_cur = source_conn.cursor()
        target_cur = target_conn.cursor()
        target_cur.execute("SET LOCAL statement_timeout = '180s';")

        for table in TABLE_ORDER:
            inspector = inspect(aws_engine)
            info = inspector.get_columns(table)
            columns = [c["name"] for c in info]
            pk = inspector.get_pk_constraint(table)["constrained_columns"][0]
            json_cols = {
                c["name"] for c in info
                if str(c["type"]).lower() in ("json", "jsonb")
            }

            select_sql = sql.SQL("SELECT {} FROM {} ORDER BY {} ASC").format(
                sql.SQL(", ").join(map(sql.Identifier, columns)),
                sql.Identifier(table),
                sql.Identifier(pk),
            )
            composed_upsert = make_upsert_query(table, columns, pk, json_cols)
            try:
                upsert_sql = composed_upsert.as_string(target_cur)
            except (TypeError, AttributeError):
                upsert_sql = str(composed_upsert)

            source_cur.execute(select_sql)
            table_row_count = 0

            while True:
                batch = source_cur.fetchmany(BATCH_SIZE)
                if not batch:
                    break

                prepared = []
                for row in batch:
                    vals = list(row)
                    for idx, col in enumerate(columns):
                        if col in json_cols and vals[idx] is not None:
                            vals[idx] = Json(vals[idx])
                    prepared.append(tuple(vals))

                execute_values(target_cur, upsert_sql, prepared, page_size=BATCH_SIZE)
                table_row_count += len(prepared)

            total_processed += table_row_count
            table_stats[table] = table_row_count

        duration_ms = round((time.time() - start_time) * 1000, 2)

        if apply_changes:
            target_conn.commit()
            status = "completed"
            logger.info(f"[SYNC SUCCESS] Committed {total_processed} rows to Azure in {duration_ms} ms.")
        else:
            target_conn.rollback()
            status = "dry_run"
            logger.info(f"[SYNC DRY-RUN] Verified {total_processed} rows in {duration_ms} ms (rolled back).")

        coordinator.record_sync_complete(
            history_id=history_id,
            direction="aws_to_azure",
            rows_processed=total_processed,
            duration_ms=duration_ms,
            table_stats=table_stats,
            status=status
        )

        return {
            "status": status,
            "rows_processed": total_processed,
            "duration_ms": duration_ms,
            "table_stats": table_stats,
            "timestamp": time.time()
        }

    except Exception as e:
        if target_conn:
            try:
                target_conn.rollback()
            except Exception:
                pass

        duration_ms = round((time.time() - start_time) * 1000, 2)
        err_msg = str(e)
        logger.error(f"[SYNC FAILED] AWS -> Azure sync failed after {duration_ms} ms: {err_msg}")

        coordinator.record_sync_complete(
            history_id=history_id,
            direction="aws_to_azure",
            rows_processed=total_processed,
            duration_ms=duration_ms,
            table_stats=table_stats,
            status="failed",
            error_message=err_msg
        )
        raise

    finally:
        if source_conn:
            try:
                source_conn.rollback()
                source_conn.close()
            except Exception:
                pass
        if target_conn:
            try:
                target_conn.close()
            except Exception:
                pass
        coordinator.release_sync_lock()
