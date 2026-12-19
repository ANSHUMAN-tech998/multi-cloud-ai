import os
import hmac
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Header
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.database import get_db
from app.models import MigrationEvent, MigrationStep
from app.services.migration_service import execute_failover_pipeline

router = APIRouter()


def verify_migration_shared_secret(
    x_migration_secret: Optional[str] = Header(None, alias="X-Migration-Secret"),
    x_admin_key: Optional[str] = Header(None, alias="X-Admin-Key"),
    x_promotion_secret: Optional[str] = Header(None, alias="X-RDS-Promotion-Secret"),
) -> bool:
    """
    Guards all POST/PUT/DELETE migration and simulation endpoints with a mandatory shared secret.
    - If MIGRATION_SHARED_SECRET (or RDS_PROMOTION_SECRET / ADMIN_API_KEY) is not configured on the server, returns 503.
    - Uses hmac.compare_digest to prevent timing attacks.
    - Rejects missing or non-matching secrets with HTTP 401.
    """
    expected_secret = (
        os.getenv("MIGRATION_SHARED_SECRET")
        or os.getenv("RDS_PROMOTION_SECRET")
        or os.getenv("ADMIN_API_KEY")
    )
    if not expected_secret:
        raise HTTPException(
            status_code=503,
            detail="Migration operations unavailable: MIGRATION_SHARED_SECRET is not configured on the server."
        )

    provided = x_migration_secret or x_promotion_secret or x_admin_key
    if not provided:
        raise HTTPException(
            status_code=401,
            detail="Unauthorized: Missing migration shared secret header (X-Migration-Secret)."
        )

    if not hmac.compare_digest(provided.encode("utf-8"), expected_secret.encode("utf-8")):
        raise HTTPException(
            status_code=401,
            detail="Unauthorized: Invalid migration shared secret."
        )

    return True


def get_server_promotion_permission() -> bool:
    """
    Server-side promotion safety gate:
    1. ENABLE_REAL_RDS_PROMOTION must be explicitly set to 'true' in server environment (default: false).
    2. DRY_RUN must not be 'true'.
    Client request JSON payload cannot enable RDS promotion under any circumstances.
    """
    is_dry_run = os.getenv("DRY_RUN", "false").lower() in ("true", "1", "yes")
    if is_dry_run:
        return False

    server_enabled = os.getenv("ENABLE_REAL_RDS_PROMOTION", "false").lower() in ("true", "1", "yes")
    return server_enabled


class MigrationTriggerRequest(BaseModel):
    source_instance_id: int = 1
    target_region_id: Optional[int] = None
    max_acceptable_lag_seconds: float = 30.0

    model_config = ConfigDict(extra="forbid")



class MigrationStepOut(BaseModel):
    id: int
    step_name: str
    status: str
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    details: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class MigrationDetailOut(BaseModel):
    id: int
    source_instance_id: int
    target_region_id: Optional[int] = None
    trigger_reason: str
    failure_probability_at_trigger: Optional[float] = None
    status: str
    started_at: datetime
    completed_at: Optional[datetime] = None
    steps: List[MigrationStepOut] = []

    model_config = ConfigDict(from_attributes=True)


@router.post("/trigger")
def trigger_migration(
    payload: MigrationTriggerRequest,
    db: Session = Depends(get_db),
    _secret_ok: bool = Depends(verify_migration_shared_secret),
    server_allow_promotion: bool = Depends(get_server_promotion_permission)
):
    """
    Executes the genuine 8-stage AWS cross-region failover and transaction recovery pipeline.
    Guarded by mandatory shared secret (503 if unconfigured, 401 if invalid).
    RDS promotion is strictly guarded by server-side gating (ENABLE_REAL_RDS_PROMOTION=true and DRY_RUN!=true).
    """
    event = execute_failover_pipeline(
        db=db,
        source_instance_id=payload.source_instance_id,
        target_region_id=payload.target_region_id,
        allow_rds_promotion=server_allow_promotion,
        max_acceptable_lag_seconds=payload.max_acceptable_lag_seconds,
    )

    steps_data = [
        {
            "id": s.id,
            "step_name": s.step_name,
            "status": s.status,
            "started_at": s.started_at,
            "completed_at": s.completed_at,
            "details": s.details,
        }
        for s in event.steps
    ]

    is_success = event.status == "completed"
    return {
        "event_id": event.id,
        "status": event.status,
        "message": "Migration pipeline completed successfully." if is_success else f"Migration pipeline halted with status '{event.status}'.",
        "migration": {
            "id": event.id,
            "source_instance_id": event.source_instance_id,
            "target_region_id": event.target_region_id,
            "trigger_reason": event.trigger_reason,
            "failure_probability_at_trigger": event.failure_probability_at_trigger,
            "status": event.status,
            "started_at": event.started_at,
            "completed_at": event.completed_at,
            "steps": steps_data,
        }
    }


@router.get("/latest", response_model=Optional[MigrationDetailOut])
def get_latest_migration(db: Session = Depends(get_db)):
    event = (
        db.query(MigrationEvent)
        .order_by(desc(MigrationEvent.started_at))
        .first()
    )
    return event


@router.get("/status")
def get_migration_status(db: Session = Depends(get_db)):
    """
    Returns current live migration status, active controller state, and step timeline.
    """
    latest_event = (
        db.query(MigrationEvent)
        .order_by(desc(MigrationEvent.started_at))
        .first()
    )

    in_progress = (
        latest_event is not None
        and latest_event.status in ("pending", "provisioning", "validating", "cutover")
    )

    state = "idle"
    if in_progress:
        state = "in_progress"
    elif latest_event and latest_event.status == "completed":
        state = "completed"
    elif latest_event and latest_event.status == "failed":
        state = "failed"

    steps_data = []
    if latest_event:
        steps_data = [
            {
                "id": s.id,
                "step_name": s.step_name,
                "status": s.status,
                "started_at": s.started_at,
                "completed_at": s.completed_at,
                "details": s.details,
            }
            for s in latest_event.steps
        ]

    return {
        "status": "success",
        "current_state": state,
        "is_locked": in_progress,
        "active_migration_id": latest_event.id if latest_event else None,
        "controller_health": "healthy",
        "last_evaluated_at": datetime.now(timezone.utc),
        "latest_event": {
            "id": latest_event.id,
            "source_instance_id": latest_event.source_instance_id,
            "target_region_id": latest_event.target_region_id,
            "trigger_reason": latest_event.trigger_reason,
            "failure_probability_at_trigger": float(latest_event.failure_probability_at_trigger) if latest_event.failure_probability_at_trigger else None,
            "status": latest_event.status,
            "started_at": latest_event.started_at,
            "completed_at": latest_event.completed_at,
            "steps": steps_data,
        } if latest_event else None
    }

