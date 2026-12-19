

"""
Idempotent Baseline Restoration Service for Multi-Cloud AI.

Enforces the strict BASELINE specification:
- Azure PG cluster_coordination (authoritative): active_writer='aws', NORMAL,
  fence_token = (highest ever seen) + 1, never reset to a lower number.
- AWS RDS copy matches (best-effort).
- The instances row = AWS Mumbai (region_id 1) on BOTH databases.
- Resets coordinator and failover_manager in-memory state.
- Records exact before/after state to scratch/change_journal.md.
"""

import os
import sys
import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Any, Optional
from sqlalchemy import text

# Configure logger
logger = logging.getLogger("app.services.restore_baseline")
if not logger.handlers:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")


def _record_to_change_journal(
    action: str,
    before_vals: Dict[str, Any],
    after_vals: Dict[str, Any],
    status: str
):
    """Logs state changes to scratch/change_journal.md before and after execution."""
    journal_path = Path(__file__).resolve().parents[3] / "scratch" / "change_journal.md"
    if not journal_path.exists():
        journal_path = Path("/app/scratch/change_journal.md")
    
    timestamp = datetime.now(timezone.utc).isoformat()
    before_str = json.dumps(before_vals)
    after_str = json.dumps(after_vals)

    row = f"| {timestamp} | {action} | `{before_str}` | `{after_str}` | {status} |\n"
    try:
        journal_path.parent.mkdir(parents=True, exist_ok=True)
        with open(journal_path, "a", encoding="utf-8") as f:
            f.write(row)
    except Exception as e:
        logger.warning(f"Could not append to change journal: {e}")


def restore_baseline() -> Dict[str, Any]:
    """
    Restores the clean authoritative baseline across Azure PG and AWS RDS.
    Idempotent: can be executed multiple times safely.
    Always increments fence_token to (highest ever seen) + 1.
    """
    from app.database import azure_engine, aws_engine
    from app.services.cluster_coordinator import coordinator, WriterRole, ClusterState
    from app.services.failover_manager import failover_manager

    now_utc = datetime.now(timezone.utc)
    logger.info(f"[RESTORE BASELINE] Initiating baseline restoration at {now_utc.isoformat()}...")

    before_state = {
        "azure_coordinator": None,
        "azure_instance_region": None,
        "aws_coordinator": None,
        "aws_instance_region": None,
    }

    # 1. Read current state from Azure PostgreSQL (authoritative)
    az_fence_token = 1
    if azure_engine:
        try:
            with azure_engine.connect() as az_conn:
                row = az_conn.execute(
                    text("SELECT active_writer, cluster_state, fence_token, last_failover_reason, last_failover_at FROM cluster_coordination WHERE id = 1;")
                ).fetchone()
                if row:
                    before_state["azure_coordinator"] = {
                        "active_writer": row[0],
                        "cluster_state": row[1],
                        "fence_token": int(row[2]),
                        "last_failover_reason": row[3],
                        "last_failover_at": row[4].isoformat() if row[4] else None
                    }
                    az_fence_token = int(row[2])

                inst_row = az_conn.execute(text("SELECT id, region_id FROM instances WHERE id = 1;")).fetchone()
                if inst_row:
                    before_state["azure_instance_region"] = int(inst_row[1])
        except Exception as e:
            logger.error(f"[RESTORE BASELINE] Error querying Azure PG: {e}")
            raise RuntimeError(f"Cannot restore baseline: Authoritative Azure PG unreachable: {e}")

    # 2. Read current state from AWS RDS (best-effort)
    aws_fence_token = 1
    if aws_engine:
        try:
            with aws_engine.connect() as aws_conn:
                row = aws_conn.execute(
                    text("SELECT active_writer, cluster_state, fence_token FROM cluster_coordination WHERE id = 1;")
                ).fetchone()
                if row:
                    before_state["aws_coordinator"] = {
                        "active_writer": row[0],
                        "cluster_state": row[1],
                        "fence_token": int(row[2])
                    }
                    aws_fence_token = int(row[2])

                inst_row = aws_conn.execute(text("SELECT id, region_id FROM instances WHERE id = 1;")).fetchone()
                if inst_row:
                    before_state["aws_instance_region"] = int(inst_row[1])
        except Exception as e:
            logger.warning(f"[RESTORE BASELINE] AWS RDS unreachable during pre-read: {e}")

    # 3. Compute monotonically increasing fence token: (highest ever seen) + 1
    highest_seen = max(az_fence_token, aws_fence_token, coordinator._cached_fence_token, 1)
    new_fence_token = highest_seen + 1
    logger.info(f"[RESTORE BASELINE] Highest fence token seen: #{highest_seen}. New authoritative fence token: #{new_fence_token}.")

    after_state = {
        "azure_coordinator": None,
        "azure_instance_region": None,
        "aws_coordinator": None,
        "aws_instance_region": None,
        "new_fence_token": new_fence_token
    }

    # 4. Update Azure PostgreSQL (authoritative)
    with azure_engine.connect() as az_conn:
        az_conn.execute(
            text("""
            UPDATE cluster_coordination
            SET active_writer = 'aws',
                cluster_state = 'NORMAL',
                fence_token = :token,
                writer_assigned_at = now(),
                last_failover_reason = NULL,
                last_failover_at = NULL,
                last_failback_at = now(),
                locked_by = NULL,
                lock_expires_at = NULL,
                updated_at = now()
            WHERE id = 1;
            """),
            {"token": new_fence_token}
        )
        az_conn.execute(text("UPDATE instances SET region_id = 1 WHERE id = 1;"))
        az_conn.commit()

        # Re-query after state
        row = az_conn.execute(
            text("SELECT active_writer, cluster_state, fence_token FROM cluster_coordination WHERE id = 1;")
        ).fetchone()
        inst_row = az_conn.execute(text("SELECT id, region_id FROM instances WHERE id = 1;")).fetchone()
        after_state["azure_coordinator"] = {
            "active_writer": row[0],
            "cluster_state": row[1],
            "fence_token": int(row[2])
        }
        after_state["azure_instance_region"] = int(inst_row[1])

    # 5. Update AWS RDS (best-effort match)
    if aws_engine:
        try:
            with aws_engine.connect() as aws_conn:
                aws_conn.execute(
                    text("""
                    UPDATE cluster_coordination
                    SET active_writer = 'aws',
                        cluster_state = 'NORMAL',
                        fence_token = :token,
                        writer_assigned_at = now(),
                        last_failover_reason = NULL,
                        last_failover_at = NULL,
                        last_failback_at = now(),
                        locked_by = NULL,
                        lock_expires_at = NULL,
                        updated_at = now()
                    WHERE id = 1;
                    """),
                    {"token": new_fence_token}
                )
                aws_conn.execute(text("UPDATE instances SET region_id = 1 WHERE id = 1;"))
                aws_conn.commit()

                row = aws_conn.execute(
                    text("SELECT active_writer, cluster_state, fence_token FROM cluster_coordination WHERE id = 1;")
                ).fetchone()
                inst_row = aws_conn.execute(text("SELECT id, region_id FROM instances WHERE id = 1;")).fetchone()
                after_state["aws_coordinator"] = {
                    "active_writer": row[0],
                    "cluster_state": row[1],
                    "fence_token": int(row[2])
                }
                after_state["aws_instance_region"] = int(inst_row[1])
                logger.info("[RESTORE BASELINE] AWS RDS cluster_coordination and instance updated successfully.")
        except Exception as e:
            logger.warning(f"[RESTORE BASELINE] Best-effort update of AWS RDS failed: {e}")
            after_state["aws_coordinator"] = f"unreachable ({e})"

    # 6. Reset in-memory cached state across services
    coordinator._cached_active_writer = WriterRole.AWS
    coordinator._cached_cluster_state = ClusterState.NORMAL
    coordinator._cached_fence_token = new_fence_token
    coordinator._last_state_refresh = 0.0

    failover_manager.failover_triggered = False
    failover_manager.consecutive_dual_failures = 0
    failover_manager.consecutive_aws_failures = 0

    # Dispose connection pools so stale connections are purged
    try:
        azure_engine.dispose()
        if aws_engine:
            aws_engine.dispose()
    except Exception:
        pass

    # 7. Record to Change Journal
    _record_to_change_journal(
        action=f"restore_baseline() -> active_writer='aws', token={new_fence_token}",
        before_vals=before_state,
        after_vals=after_state,
        status="SUCCESS"
    )

    logger.info(
        f"[RESTORE BASELINE COMPLETED] Baseline restored successfully. "
        f"Active Writer: AWS. Fence Token: #{new_fence_token}. Region: 1 (AWS Mumbai)."
    )

    return {
        "status": "success",
        "action": "restore_baseline",
        "authoritative_source": "azure_pg",
        "new_fence_token": new_fence_token,
        "before_state": before_state,
        "after_state": after_state,
        "timestamp": now_utc.isoformat()
    }


if __name__ == "__main__":
    try:
        res = restore_baseline()
        print("\n=== BASELINE RESTORATION SUCCESSFUL ===")
        print(json.dumps(res, indent=2))
        sys.exit(0)
    except Exception as exc:
        print(f"\n=== BASELINE RESTORATION FAILED: {exc} ===")
        sys.exit(1)
