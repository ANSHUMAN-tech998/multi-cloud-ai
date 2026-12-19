import argparse
import sys
from pathlib import Path

from dotenv import load_dotenv
from psycopg2 import sql
from psycopg2.extras import Json, execute_values
from sqlalchemy import inspect

BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR / ".env")
sys.path.insert(0, str(BACKEND_DIR))

from app.database import aws_engine, azure_engine

TABLE_ORDER = [
    "users", "cloud_regions", "applications", "instances",
    "transaction_journal", "migration_events", "alerts",
    "metrics", "predictions", "migration_steps",
    "ai_reports", "latest_organic_metrics",
]

BATCH_SIZE = 500


def validate_schema():
    a = inspect(aws_engine)
    b = inspect(azure_engine)

    for table in TABLE_ORDER:
        ac = {c["name"]: str(c["type"]) for c in a.get_columns(table)}
        bc = {c["name"]: str(c["type"]) for c in b.get_columns(table)}

        if ac != bc:
            if set(ac) != set(bc):
                raise RuntimeError(f"Column mismatch: {table}")
            raise RuntimeError(f"Column type/order mismatch: {table}")

        apk = a.get_pk_constraint(table)["constrained_columns"]
        bpk = b.get_pk_constraint(table)["constrained_columns"]

        if apk != bpk or len(apk) != 1:
            raise RuntimeError(f"Primary key mismatch: {table}")

    print("Schema validation passed for all 12 tables.")


def make_upsert(table, columns, pk, json_columns):
    updates = [c for c in columns if c != pk]

    query = sql.SQL(
        "INSERT INTO {} ({}) VALUES %s "
        "ON CONFLICT ({}) "
    ).format(
        sql.Identifier(table),
        sql.SQL(", ").join(map(sql.Identifier, columns)),
        sql.Identifier(pk),
    )

    if not updates:
        return query + sql.SQL("DO NOTHING")

    assignments = sql.SQL(", ").join(
        sql.SQL("{} = EXCLUDED.{}").format(
            sql.Identifier(c), sql.Identifier(c)
        )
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

    return query + sql.SQL(
        "DO UPDATE SET {} WHERE ({})"
    ).format(assignments, sql.SQL(" OR ").join(differences))


from app.services.database_sync import execute_sync_aws_to_azure


def sync(apply_changes=False):
    if azure_engine is None:
        raise RuntimeError("AZURE_DATABASE_URL is missing.")

    result = execute_sync_aws_to_azure(
        aws_engine=aws_engine,
        azure_engine=azure_engine,
        apply_changes=apply_changes,
        triggered_by="manual_cli"
    )

    if result.get("status") == "skipped":
        print(f"SYNC SKIPPED: {result.get('reason')}")
        return

    print("SYNC DETAILS:")
    for tbl, cnt in result.get("table_stats", {}).items():
        print(f"  {tbl}: {cnt} rows")

    if apply_changes:
        print("AZURE TRANSACTION COMMITTED.", flush=True)
    else:
        print("DRY RUN: Azure transaction rolled back.", flush=True)

    print(f"Total source rows processed: {result.get('rows_processed', 0)} in {result.get('duration_ms', 0)} ms", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Commit changes to Azure.",
    )
    args = parser.parse_args()

    if args.apply:
        print("LIVE AWS TO AZURE SYNC REQUESTED.", flush=True)

    sync(apply_changes=args.apply)

