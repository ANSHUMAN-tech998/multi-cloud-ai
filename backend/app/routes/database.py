"""
Database Monitoring & Failover Control Endpoints for Multi-Cloud-AI.

Endpoints:
- GET  /api/database/status
- GET  /api/database/replication-status
- GET  /api/database/failover-history
- GET  /api/database/sync-history
- POST /api/database/sync
- POST /api/database/failover
- POST /api/database/failback
"""

from typing import Optional, List, Dict, Any
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.services.failover_manager import failover_manager
from app.services.cluster_coordinator import coordinator

router = APIRouter()


class FailoverRequest(BaseModel):
    reason: Optional[str] = "Manual failover requested via API"


class FailbackRequest(BaseModel):
    dry_run: Optional[bool] = False


class SyncRequest(BaseModel):
    apply_changes: Optional[bool] = True


@router.get("/status")
def get_database_status():
    """
    Returns high-level health and active writer role status for AWS RDS and Azure PostgreSQL.
    """
    return failover_manager.get_cluster_status()


@router.get("/replication-status")
def get_replication_status():
    """
    Returns replication and synchronization telemetry:
    - Current active writer
    - Last sync timestamp & duration
    - Estimated synchronization lag in seconds (time since last successful sync)
    - Sync guard state (active when Azure is writing)
    - Recent sync runs
    """
    status_info = failover_manager.get_cluster_status()
    sync_info = status_info.get("synchronization", {})
    recent_runs = coordinator.get_sync_history(limit=5)

    return {
        "active_database": status_info.get("active_database"),
        "cluster_state": status_info.get("cluster_state"),
        "fence_token": status_info.get("fence_token"),
        "last_successful_sync": sync_info.get("last_successful_sync"),
        "last_sync_duration_ms": sync_info.get("last_sync_duration_ms"),
        "rows_synchronized": sync_info.get("last_sync_rows", 0),
        "replication_lag_seconds": sync_info.get("replication_lag_seconds"),
        "sync_guard_active": sync_info.get("sync_guard_active", False),
        "sync_interval_seconds": sync_info.get("interval_seconds", 300),
        "recent_sync_runs": recent_runs
    }


@router.get("/failover-history")
def get_failover_history():
    """
    Returns failover and failback transition events with timestamps and reasons.
    """
    coord_state = coordinator.get_cluster_state()
    return {
        "current_active_database": failover_manager.get_active_database_name(),
        "cluster_state": coord_state.get("cluster_state"),
        "fence_token": coord_state.get("fence_token"),
        "last_failover_at": coord_state.get("last_failover_at"),
        "last_failover_reason": coord_state.get("last_failover_reason"),
        "last_failback_at": coord_state.get("last_failback_at"),
        "history": failover_manager.failover_history
    }


@router.get("/sync-history")
def get_sync_history(limit: int = 20):
    """
    Returns historical synchronization logs (rows processed, durations, table stats, errors).
    """
    return coordinator.get_sync_history(limit=limit)


@router.post("/sync")
def trigger_synchronization(payload: SyncRequest = SyncRequest()):
    """
    Manually triggers an AWS-to-Azure database synchronization run.
    Guarded: Will reject execution if Azure is currently the active writer.
    """
    try:
        res = failover_manager.trigger_sync(
            apply_changes=payload.apply_changes,
            triggered_by="api_manual"
        )
        return res
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Synchronization failed: {str(e)}"
        )


@router.post("/failover")
def trigger_manual_failover(payload: FailoverRequest = FailoverRequest()):
    """
    Triggers immediate failover from AWS to Azure:
    - Verifies Azure connectivity
    - Evicts AWS connection pool
    - Sets Azure as active writer with incremented fencing token
    - Directs all subsequent queries to Azure
    """
    res = failover_manager.trigger_failover(reason=payload.reason)
    if res.get("status") == "aborted":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=res.get("reason")
        )
    return res


@router.post("/failback")
def trigger_manual_failback(payload: FailbackRequest = FailbackRequest()):
    """
    Triggers safe failback from Azure to AWS:
    - Validates AWS RDS connectivity and health
    - Reconciles Azure-created records (IDs >= 1,000,000,000) back to AWS
    - Performs natural-key conflict verification
    - Advances AWS sequences safely
    - Restores AWS as the active writer
    """
    try:
        res = failover_manager.trigger_failback(dry_run=payload.dry_run)
        if res.get("status") == "failed":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=res
            )
        return res
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failback failed: {str(e)}"
        )


@router.post("/restore-baseline")
def trigger_restore_baseline():
    """
    Idempotent baseline restoration endpoint:
    - Authoritative Azure PG cluster_coordination set to active_writer='aws', NORMAL.
    - Fence token set to (highest ever seen) + 1 (never reset to lower number).
    - AWS RDS copy updated best-effort.
    - Instances row reset to AWS Mumbai (region_id=1) on both databases.
    - Coordinator in-memory cache and failover manager state reset.
    """
    try:
        from app.services.restore_baseline import restore_baseline
        return restore_baseline()
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Restore baseline failed: {str(e)}"
        )

