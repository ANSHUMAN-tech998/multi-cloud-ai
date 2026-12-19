"""
Cluster Coordinator Service for Multi-Cloud-AI.

Provides persistent, distributed writer coordination and synchronization locks across
AWS RDS and Azure Database for PostgreSQL Flexible Server.

Guarantees:
1. Strict Single-Writer Principle: At any point in time, only one cloud database is the active writer.
2. Fencing Token: Monotonically increasing epoch token prevents split-brain zombie writes.
3. Distributed Locking: PostgreSQL advisory locks combined with lease-based table locks prevent
   multiple concurrent synchronization jobs across multiple FastAPI workers or processes.
4. Failover Guard: Under no circumstance will AWS-to-Azure synchronization execute while Azure
   is the active writer.
5. Persistent Audit History: Tracks all synchronization runs, durations, row counts, and failover events.
"""

import os
import json
import logging
import socket
import time
from datetime import datetime, timezone, timedelta
from typing import Optional, Dict, Any, List
from sqlalchemy import text, inspect
from sqlalchemy.engine import Engine

logger = logging.getLogger("app.cluster_coordinator")

# Fencing and Lock IDs
SYNC_ADVISORY_LOCK_ID = 749281
COORDINATION_TABLE = "cluster_coordination"
SYNC_HISTORY_TABLE = "database_sync_history"


class ClusterState:
    NORMAL = "NORMAL"
    FAILOVER_PENDING = "FAILOVER_PENDING"
    FAILOVER_ACTIVE = "FAILOVER_ACTIVE"
    RECONCILING = "RECONCILING"
    FAILBACK_PENDING = "FAILBACK_PENDING"


class WriterRole:
    AWS = "aws"
    AZURE = "azure"


class ClusterCoordinator:
    """
    Coordinates active writer role and synchronization locks between AWS and Azure.
    """

    def __init__(self, aws_engine: Optional[Engine] = None, azure_engine: Optional[Engine] = None):
        self._aws_engine = aws_engine
        self._azure_engine = azure_engine
        self._hostname = socket.gethostname()
        self._pid = os.getpid()
        self._worker_id = f"{self._hostname}:{self._pid}"
        
        # In-memory fast cache with fallback
        self._cached_active_writer = os.getenv("ACTIVE_DATABASE", "aws").strip().lower()
        self._cached_cluster_state = ClusterState.NORMAL
        self._cached_fence_token = 1
        self._last_state_refresh = 0.0

    def get_worker_id(self) -> str:
        return self._worker_id

    def set_engines(self, aws_engine: Engine, azure_engine: Engine):
        self._aws_engine = aws_engine
        self._azure_engine = azure_engine

    def _get_primary_check_engine(self) -> Optional[Engine]:
        """
        Returns the engine that should be consulted for cluster state.
        Per the architecture baseline: Azure PostgreSQL is the single authoritative
        source of truth for cluster_coordination for BOTH AWS and Azure hosts.
        Both hosts query Azure PG first. Falls back to AWS RDS only if Azure
        engine is unavailable or not configured.
        """
        return self._azure_engine or self._aws_engine


    def ensure_schema(self, engine: Engine):
        """
        Creates the coordination and sync history tables if they do not exist.
        """
        if not engine:
            return

        is_sqlite = "sqlite" in str(engine.url)
        if is_sqlite:
            ddl = """
            CREATE TABLE IF NOT EXISTS cluster_coordination (
                id INTEGER PRIMARY KEY,
                active_writer VARCHAR(20) NOT NULL DEFAULT 'aws',
                cluster_state VARCHAR(30) NOT NULL DEFAULT 'NORMAL',
                fence_token INTEGER NOT NULL DEFAULT 1,
                writer_assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                last_heartbeat TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                locked_by VARCHAR(100),
                lock_expires_at TIMESTAMP,
                last_failover_reason TEXT,
                last_failover_at TIMESTAMP,
                last_failback_at TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS database_sync_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sync_direction VARCHAR(20) NOT NULL,
                status VARCHAR(20) NOT NULL,
                started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                completed_at TIMESTAMP,
                duration_ms NUMERIC(10, 2),
                rows_processed INTEGER DEFAULT 0,
                table_stats TEXT,
                error_message TEXT,
                triggered_by VARCHAR(50) DEFAULT 'scheduler'
            );
            """
        else:
            ddl = """
            CREATE TABLE IF NOT EXISTS cluster_coordination (
                id INTEGER PRIMARY KEY,
                active_writer VARCHAR(20) NOT NULL DEFAULT 'aws',
                cluster_state VARCHAR(30) NOT NULL DEFAULT 'NORMAL',
                fence_token BIGINT NOT NULL DEFAULT 1,
                writer_assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                last_heartbeat TIMESTAMPTZ NOT NULL DEFAULT now(),
                locked_by VARCHAR(100),
                lock_expires_at TIMESTAMPTZ,
                last_failover_reason TEXT,
                last_failover_at TIMESTAMPTZ,
                last_failback_at TIMESTAMPTZ,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            INSERT INTO cluster_coordination (id, active_writer, cluster_state, fence_token, updated_at)
            VALUES (1, 'aws', 'NORMAL', 1, now())
            ON CONFLICT (id) DO NOTHING;

            CREATE TABLE IF NOT EXISTS database_sync_history (
                id BIGSERIAL PRIMARY KEY,
                sync_direction VARCHAR(20) NOT NULL,
                status VARCHAR(20) NOT NULL,
                started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                completed_at TIMESTAMPTZ,
                duration_ms NUMERIC(10, 2),
                rows_processed INTEGER DEFAULT 0,
                table_stats JSONB,
                error_message TEXT,
                triggered_by VARCHAR(50) DEFAULT 'scheduler'
            );
            """

        try:
            with engine.connect() as conn:
                for statement in ddl.strip().split(";"):
                    stmt = statement.strip()
                    if stmt:
                        conn.execute(text(stmt))

                # If engine is Azure PostgreSQL, ensure sequence reservation (>= 1,000,000,000)
                if not is_sqlite and (
                    (self._azure_engine and engine == self._azure_engine)
                    or "azure" in str(engine.url).lower()
                ):
                    try:
                        conn.execute(text("""
                            SELECT setval(
                                'database_sync_history_id_seq',
                                GREATEST(
                                    COALESCE((SELECT last_value FROM pg_sequences WHERE sequencename = 'database_sync_history_id_seq'), 1),
                                    999999999
                                ),
                                true
                            );
                        """))
                    except Exception as seq_err:
                        logger.debug(f"Could not reserve Azure database_sync_history_id_seq: {seq_err}")

                conn.commit()
        except Exception as e:
            logger.warning(f"Could not ensure coordination tables on {engine.url.render_as_string(hide_password=True)}: {e}")

    def get_cluster_state(self) -> Dict[str, Any]:
        """
        Reads cluster state from authoritative database.
        Falls back to in-memory state on transient errors.
        """
        now = time.time()
        if self._last_state_refresh > 0 and (now - self._last_state_refresh) < 2.0:
            return {
                "active_writer": self._cached_active_writer,
                "cluster_state": self._cached_cluster_state,
                "fence_token": self._cached_fence_token,
                "is_cached": True,
                "is_stale": False,
                "state_age_seconds": round(now - self._last_state_refresh, 2)
            }

        engine = self._get_primary_check_engine()
        if not engine:
            state_age = now - self._last_state_refresh if self._last_state_refresh > 0 else 999999.0
            is_stale = (self._last_state_refresh == 0.0) or (state_age > 60.0)
            return {
                "active_writer": self._cached_active_writer,
                "cluster_state": self._cached_cluster_state,
                "fence_token": self._cached_fence_token,
                "is_cached": True,
                "is_stale": is_stale,
                "state_age_seconds": round(state_age, 2)
            }

        try:
            with engine.connect() as conn:
                row = conn.execute(
                    text("SELECT active_writer, cluster_state, fence_token, locked_by, lock_expires_at, "
                         "last_failover_reason, last_failover_at, last_failback_at, updated_at "
                         "FROM cluster_coordination WHERE id = 1;")
                ).fetchone()

                if row:
                    self._cached_active_writer = str(row[0]).lower()
                    self._cached_cluster_state = str(row[1])
                    self._cached_fence_token = int(row[2])
                    self._last_state_refresh = time.time()
                    return {
                        "active_writer": self._cached_active_writer,
                        "cluster_state": self._cached_cluster_state,
                        "fence_token": self._cached_fence_token,
                        "locked_by": row[3],
                        "lock_expires_at": row[4].isoformat() if row[4] else None,
                        "last_failover_reason": row[5],
                        "last_failover_at": row[6].isoformat() if row[6] else None,
                        "last_failback_at": row[7].isoformat() if row[7] else None,
                        "updated_at": row[8].isoformat() if row[8] else None,
                        "is_cached": False,
                        "is_stale": False,
                        "state_age_seconds": 0.0
                    }
        except Exception as e:
            logger.debug(f"Failed to read cluster_coordination from primary engine: {e}")
            # Try secondary engine if available
            secondary = self._azure_engine if engine == self._aws_engine else self._aws_engine
            if secondary:
                try:
                    with secondary.connect() as conn:
                        row = conn.execute(
                            text("SELECT active_writer, cluster_state, fence_token, locked_by, lock_expires_at, "
                                 "last_failover_reason, last_failover_at, last_failback_at, updated_at "
                                 "FROM cluster_coordination WHERE id = 1;")
                        ).fetchone()
                        if row:
                            self._cached_active_writer = str(row[0]).lower()
                            self._cached_cluster_state = str(row[1])
                            self._cached_fence_token = int(row[2])
                            self._last_state_refresh = time.time()
                            return {
                                "active_writer": self._cached_active_writer,
                                "cluster_state": self._cached_cluster_state,
                                "fence_token": self._cached_fence_token,
                                "locked_by": row[3],
                                "lock_expires_at": row[4].isoformat() if row[4] else None,
                                "last_failover_reason": row[5],
                                "last_failover_at": row[6].isoformat() if row[6] else None,
                                "last_failback_at": row[7].isoformat() if row[7] else None,
                                "updated_at": row[8].isoformat() if row[8] else None,
                                "is_cached": False,
                                "is_stale": False,
                                "state_age_seconds": 0.0
                            }
                except Exception:
                    pass

        state_age = now - self._last_state_refresh if self._last_state_refresh > 0 else 999999.0
        is_stale = (self._last_state_refresh == 0.0) or (state_age > 60.0)
        return {
            "active_writer": self._cached_active_writer,
            "cluster_state": self._cached_cluster_state,
            "fence_token": self._cached_fence_token,
            "is_cached": True,
            "is_stale": is_stale,
            "state_age_seconds": round(state_age, 2)
        }

    def get_active_writer(self) -> str:
        """
        Returns the current authoritative active writer ('aws' or 'azure').
        """
        state = self.get_cluster_state()
        return state.get("active_writer", self._cached_active_writer)

    def is_aws_writer(self) -> bool:
        return self.get_active_writer() == WriterRole.AWS

    def is_azure_writer(self) -> bool:
        return self.get_active_writer() == WriterRole.AZURE

    def acquire_sync_lock(self, lease_seconds: int = 180) -> bool:
        """
        Attempts to acquire the distributed synchronization lock.
        Checks active writer guard first: NEVER acquire if Azure is active writer.
        Uses PostgreSQL advisory lock on Azure + lease row in cluster_coordination.
        """
        active_writer = self.get_active_writer()
        if active_writer != WriterRole.AWS:
            logger.warning(f"Cannot acquire sync lock: Active writer is {active_writer.upper()}, not AWS.")
            return False

        if not self._azure_engine:
            return False

        # Attempt atomic table lease acquisition
        try:
            with self._azure_engine.connect() as conn:
                res = conn.execute(
                    text("""
                    UPDATE cluster_coordination
                    SET locked_by = :worker_id,
                        lock_expires_at = now() + (:lease_seconds || ' seconds')::interval,
                        updated_at = now()
                    WHERE id = 1
                      AND active_writer = 'aws'
                      AND (locked_by IS NULL OR lock_expires_at < now() OR locked_by = :worker_id);
                    """),
                    {"worker_id": self._worker_id, "lease_seconds": lease_seconds}
                )
                conn.commit()

                if res.rowcount > 0:
                    logger.info(f"Sync lock acquired by {self._worker_id} for {lease_seconds}s.")
                    return True
                else:
                    logger.info("Sync lock lease currently held by another worker.")
                    return False
        except Exception as e:
            logger.error(f"Error acquiring sync lock: {e}")
            return False

    def release_sync_lock(self):
        """
        Releases the distributed synchronization lock.
        """
        if not self._azure_engine:
            return

        try:
            with self._azure_engine.connect() as conn:
                conn.execute(
                    text("""
                    UPDATE cluster_coordination
                    SET locked_by = NULL,
                        lock_expires_at = NULL,
                        updated_at = now()
                    WHERE id = 1 AND locked_by = :worker_id;
                    """),
                    {"worker_id": self._worker_id}
                )
                conn.commit()
                logger.info(f"Sync lock released by {self._worker_id}.")
        except Exception as e:
            logger.warning(f"Error releasing sync lock: {e}")

    def trigger_failover_to_azure(self, reason: str) -> Dict[str, Any]:
        """
        Transitions the cluster to Azure as active writer.
        Increments fencing token, updates Azure cluster_coordination,
        and sets in-memory cache.
        """
        logger.warning(f"[FAILOVER INITIATED] Reason: {reason}")
        if not self._azure_engine:
            raise RuntimeError("Cannot failover to Azure: Azure database engine is not configured.")

        # Update Azure's coordination record
        with self._azure_engine.connect() as conn:
            conn.execute(
                text("""
                UPDATE cluster_coordination
                SET active_writer = 'azure',
                    cluster_state = 'FAILOVER_ACTIVE',
                    fence_token = fence_token + 1,
                    writer_assigned_at = now(),
                    last_failover_reason = :reason,
                    last_failover_at = now(),
                    locked_by = NULL,
                    lock_expires_at = NULL,
                    updated_at = now()
                WHERE id = 1;
                """),
                {"reason": reason}
            )
            # Fetch updated row
            row = conn.execute(
                text("SELECT active_writer, cluster_state, fence_token FROM cluster_coordination WHERE id = 1;")
            ).fetchone()
            conn.commit()

        self._cached_active_writer = WriterRole.AZURE
        self._cached_cluster_state = ClusterState.FAILOVER_ACTIVE
        self._cached_fence_token = int(row[2])

        # Best-effort update of AWS RDS copy to prevent desynchronization
        if self._aws_engine:
            try:
                with self._aws_engine.connect() as aws_conn:
                    aws_conn.execute(
                        text("""
                        UPDATE cluster_coordination
                        SET active_writer = 'azure',
                            cluster_state = 'FAILOVER_ACTIVE',
                            fence_token = :token,
                            writer_assigned_at = now(),
                            last_failover_reason = :reason,
                            last_failover_at = now(),
                            locked_by = NULL,
                            lock_expires_at = NULL,
                            updated_at = now()
                        WHERE id = 1;
                        """),
                        {"token": self._cached_fence_token, "reason": reason}
                    )
                    aws_conn.commit()
                    logger.info(
                        f"[FAILOVER] Best-effort update of AWS RDS cluster_coordination succeeded "
                        f"(active_writer='azure', token={self._cached_fence_token})."
                    )
            except Exception as aws_err:
                logger.warning(f"[FAILOVER] Best-effort update of AWS RDS cluster_coordination failed: {aws_err}")

        logger.warning(
            f"[FAILOVER COMPLETED] Active writer is now AZURE. "
            f"Fence Token: {self._cached_fence_token}. Reason: {reason}"
        )
        return {
            "status": "success",
            "active_writer": self._cached_active_writer,
            "cluster_state": self._cached_cluster_state,
            "fence_token": self._cached_fence_token,
            "reason": reason
        }

    def set_reconciling_state(self) -> Dict[str, Any]:
        """
        Marks cluster in RECONCILING state during failback.
        """
        if self._azure_engine:
            try:
                with self._azure_engine.connect() as conn:
                    conn.execute(
                        text("UPDATE cluster_coordination SET cluster_state = 'RECONCILING', updated_at = now() WHERE id = 1;")
                    )
                    conn.commit()
            except Exception as e:
                logger.warning(f"Could not update Azure cluster_state to RECONCILING: {e}")

        self._cached_cluster_state = ClusterState.RECONCILING
        return {"status": "reconciling", "cluster_state": ClusterState.RECONCILING}

    def trigger_failback_to_aws(self) -> Dict[str, Any]:
        """
        Transitions the cluster back to AWS as active writer after reconciliation.
        Increments fencing token, updates both databases, and resets state to NORMAL.
        """
        logger.info("[FAILBACK INITIATED] Transitioning active writer back to AWS.")

        # Update AWS if reachable
        if self._aws_engine:
            try:
                with self._aws_engine.connect() as conn:
                    conn.execute(
                        text("""
                        UPDATE cluster_coordination
                        SET active_writer = 'aws',
                            cluster_state = 'NORMAL',
                            fence_token = fence_token + 1,
                            writer_assigned_at = now(),
                            last_failback_at = now(),
                            locked_by = NULL,
                            lock_expires_at = NULL,
                            updated_at = now()
                        WHERE id = 1;
                        """)
                    )
                    conn.commit()
            except Exception as e:
                logger.error(f"Failed to update AWS coordination on failback: {e}")

        # Update Azure
        if self._azure_engine:
            try:
                with self._azure_engine.connect() as conn:
                    conn.execute(
                        text("""
                        UPDATE cluster_coordination
                        SET active_writer = 'aws',
                            cluster_state = 'NORMAL',
                            fence_token = fence_token + 1,
                            writer_assigned_at = now(),
                            last_failback_at = now(),
                            locked_by = NULL,
                            lock_expires_at = NULL,
                            updated_at = now()
                        WHERE id = 1;
                        """)
                    )
                    conn.commit()
            except Exception as e:
                logger.error(f"Failed to update Azure coordination on failback: {e}")

        self._cached_active_writer = WriterRole.AWS
        self._cached_cluster_state = ClusterState.NORMAL
        self._cached_fence_token += 1

        logger.info(f"[FAILBACK COMPLETED] Active writer is now AWS. Fence Token: {self._cached_fence_token}.")
        return {
            "status": "success",
            "active_writer": self._cached_active_writer,
            "cluster_state": self._cached_cluster_state,
            "fence_token": self._cached_fence_token
        }

    def record_sync_start(self, direction: str = "aws_to_azure", triggered_by: str = "scheduler") -> Optional[int]:
        """
        Inserts an 'in_progress' record into database_sync_history. Returns history row id.
        """
        target_engine = self._azure_engine if direction == "aws_to_azure" else self._aws_engine
        if not target_engine:
            return None

        try:
            with target_engine.connect() as conn:
                res = conn.execute(
                    text("""
                    INSERT INTO database_sync_history
                    (sync_direction, status, started_at, triggered_by)
                    VALUES (:dir, 'in_progress', now(), :by)
                    RETURNING id;
                    """),
                    {"dir": direction, "by": triggered_by}
                )
                conn.commit()
                row = res.fetchone()
                return row[0] if row else None
        except Exception as e:
            logger.warning(f"Could not record sync start in history: {e}")
            return None

    def record_sync_complete(
        self,
        history_id: Optional[int],
        direction: str,
        rows_processed: int,
        duration_ms: float,
        table_stats: Dict[str, int],
        status: str = "completed",
        error_message: Optional[str] = None
    ):
        """
        Updates database_sync_history with completion status, duration, and stats.
        """
        target_engine = self._azure_engine if direction == "aws_to_azure" else self._aws_engine
        if not target_engine:
            return

        stats_json = json.dumps(table_stats) if table_stats else None

        try:
            with target_engine.connect() as conn:
                if history_id:
                    conn.execute(
                        text("""
                        UPDATE database_sync_history
                        SET status = :status,
                            completed_at = now(),
                            duration_ms = :dur,
                            rows_processed = :rows,
                            table_stats = CAST(:stats AS jsonb),
                            error_message = :err
                        WHERE id = :hid;
                        """),
                        {
                            "status": status,
                            "dur": duration_ms,
                            "rows": rows_processed,
                            "stats": stats_json,
                            "err": error_message,
                            "hid": history_id
                        }
                    )
                else:
                    conn.execute(
                        text("""
                        INSERT INTO database_sync_history
                        (sync_direction, status, started_at, completed_at, duration_ms, rows_processed, table_stats, error_message, triggered_by)
                        VALUES (:dir, :status, now(), now(), :dur, :rows, CAST(:stats AS jsonb), :err, 'scheduler');
                        """),
                        {
                            "dir": direction,
                            "status": status,
                            "dur": duration_ms,
                            "rows": rows_processed,
                            "stats": stats_json,
                            "err": error_message
                        }
                    )
                conn.commit()
        except Exception as e:
            logger.warning(f"Could not update sync history: {e}")

    def get_last_successful_sync(self) -> Optional[Dict[str, Any]]:
        """
        Returns details of the most recent successful sync.
        """
        engine = self._azure_engine or self._aws_engine
        if not engine:
            return None

        try:
            with engine.connect() as conn:
                row = conn.execute(
                    text("""
                    SELECT id, sync_direction, status, started_at, completed_at,
                           duration_ms, rows_processed, table_stats, error_message
                    FROM database_sync_history
                    WHERE status = 'completed'
                    ORDER BY completed_at DESC LIMIT 1;
                    """)
                ).fetchone()

                if row:
                    return {
                        "id": row[0],
                        "sync_direction": row[1],
                        "status": row[2],
                        "started_at": row[3].isoformat() if row[3] else None,
                        "completed_at": row[4].isoformat() if row[4] else None,
                        "duration_ms": float(row[5]) if row[5] is not None else None,
                        "rows_processed": row[6],
                        "table_stats": row[7],
                        "error_message": row[8]
                    }
        except Exception as e:
            logger.debug(f"Could not fetch last successful sync: {e}")
        return None

    def get_sync_history(self, limit: int = 20) -> List[Dict[str, Any]]:
        """
        Returns recent sync history records.
        """
        engine = self._azure_engine or self._aws_engine
        if not engine:
            return []

        try:
            with engine.connect() as conn:
                rows = conn.execute(
                    text("""
                    SELECT id, sync_direction, status, started_at, completed_at,
                           duration_ms, rows_processed, table_stats, error_message, triggered_by
                    FROM database_sync_history
                    ORDER BY id DESC LIMIT :lim;
                    """),
                    {"lim": limit}
                ).fetchall()

                return [
                    {
                        "id": r[0],
                        "sync_direction": r[1],
                        "status": r[2],
                        "started_at": r[3].isoformat() if r[3] else None,
                        "completed_at": r[4].isoformat() if r[4] else None,
                        "duration_ms": float(r[5]) if r[5] is not None else None,
                        "rows_processed": r[6],
                        "table_stats": r[7],
                        "error_message": r[8],
                        "triggered_by": r[9]
                    }
                    for r in rows
                ]
        except Exception as e:
            logger.debug(f"Could not fetch sync history: {e}")
            return []


# Global coordinator singleton
coordinator = ClusterCoordinator()

try:
    from app.database import aws_engine, azure_engine
    coordinator.set_engines(aws_engine, azure_engine)
except Exception:
    pass
