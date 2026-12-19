from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas import (
    ApplicationCreate,
    ApplicationOut,
    TransactionJournalOut,
    TransactionStartRequest,
    TransactionCompleteRequest,
    TransactionInterruptRequest,
    TransactionRollbackRequest,
    TransactionRecoveryRunRequest,
    TransactionRecoveryRunResponse,
    SimulateFailureRequest,
)
from app.services import transaction_recovery as service

router = APIRouter()
recovery_router = APIRouter()


# =====================================================================
# APPLICATIONS ENDPOINTS
# =====================================================================

@router.get("/applications/list", response_model=List[ApplicationOut])
def get_applications(limit: int = 50, db: Session = Depends(get_db)):
    """Lists business application records."""
    return service.list_applications(db=db, limit=limit)


@router.post("/applications/create", response_model=ApplicationOut, status_code=status.HTTP_201_CREATED)
def create_application_record(payload: ApplicationCreate, db: Session = Depends(get_db)):
    """Creates a new business application in PENDING status."""
    try:
        return service.create_application(
            db=db,
            applicant_name=payload.applicant_name,
            application_number=payload.application_number,
            region=payload.region or "ap-south-1",
            details=payload.details,
        )
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


# =====================================================================
# TRANSACTIONS ENDPOINTS
# =====================================================================

@router.get("/", response_model=List[TransactionJournalOut])
def get_transactions(limit: int = 50, db: Session = Depends(get_db)):
    """Lists recent transaction journal entries."""
    return service.list_transactions(db=db, limit=limit)


@router.get("/{transaction_id}", response_model=TransactionJournalOut)
def get_transaction_detail(transaction_id: str, db: Session = Depends(get_db)):
    """Retrieves single transaction details by transaction ID."""
    txn = service.get_transaction(db=db, transaction_id=transaction_id)
    if not txn:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Transaction '{transaction_id}' not found.")
    return txn


@router.post("/start", response_model=TransactionJournalOut)
def start_transaction_endpoint(payload: TransactionStartRequest, db: Session = Depends(get_db)):
    """
    Atomically transitions application to APPROVAL_STARTED and creates an IN_PROGRESS journal entry.
    """
    try:
        return service.start_transaction(
            db=db,
            application_id=payload.application_id,
            applicant_name=payload.applicant_name or "ABC Pvt Ltd",
            operation=payload.operation,
            source_region=payload.source_region,
            details=payload.details,
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))



@router.post("/complete", response_model=TransactionJournalOut)
def complete_transaction_endpoint(payload: TransactionCompleteRequest, db: Session = Depends(get_db)):
    """
    Atomically updates application to APPROVED (or specified final_status) and marks journal COMMITTED.
    """
    try:
        return service.complete_transaction(
            db=db,
            transaction_id=payload.transaction_id,
            final_status=payload.final_status,
            details=payload.details,
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.post("/interrupt", response_model=TransactionJournalOut)
def interrupt_transaction_endpoint(payload: TransactionInterruptRequest, db: Session = Depends(get_db)):
    """Marks an active transaction as INTERRUPTED."""
    try:
        return service.interrupt_transaction(
            db=db,
            transaction_id=payload.transaction_id,
            reason=payload.reason or "Interruption recorded",
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


# =====================================================================
# RECOVERY ENDPOINTS
# =====================================================================

@recovery_router.post("/rollback/{transaction_id}", response_model=TransactionJournalOut)
def rollback_transaction_endpoint(
    transaction_id: str,
    payload: Optional[TransactionRollbackRequest] = None,
    db: Session = Depends(get_db)
):
    """
    Applies compensating rollback for a specific transaction.
    Reverts application status to previous_status (e.g. PENDING) and marks journal ROLLED_BACK.
    """
    reason = payload.reason if payload and payload.reason else "Compensating rollback applied post-failover"
    try:
        return service.rollback_transaction(db=db, transaction_id=transaction_id, reason=reason)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@recovery_router.post("/run", response_model=TransactionRecoveryRunResponse)
def run_recovery_endpoint(
    payload: Optional[TransactionRecoveryRunRequest] = None,
    db: Session = Depends(get_db)
):
    """
    Autonomous cross-region recovery service:
    Scans for all IN_PROGRESS or INTERRUPTED transactions and restores consistent state.
    Idempotent: safe to run multiple times without duplicating rollbacks.
    """
    source_region = payload.source_region if payload else None
    try:
        result = service.recover_interrupted_transactions(db=db, source_region=source_region)
        return result
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@recovery_router.post("/simulate-failure")
def simulate_failure_endpoint(
    payload: Optional[SimulateFailureRequest] = None,
    db: Session = Depends(get_db)
):
    """
    SAFE DEMO SIMULATION:
    1. Creates/selects demo business record ('ABC Pvt Ltd' - PENDING).
    2. Starts approval (PENDING -> APPROVAL_STARTED, IN_PROGRESS).
    3. Simulates Mumbai EC2 crash (IN_PROGRESS -> INTERRUPTED).
    NOTE: Safe in development/production. Does NOT touch AWS cloud infra.
    """
    app_id = payload.application_id if payload else None
    name = payload.applicant_name if payload and payload.applicant_name else "ABC Pvt Ltd"
    region = payload.source_region if payload and payload.source_region else "ap-south-1"

    try:
        result = service.simulate_regional_failure(
            db=db,
            application_id=app_id,
            applicant_name=name,
            source_region=region,
        )
        return {
            "status": "success",
            "message": result["message"],
            "application_id": result["application"].id,
            "applicant_name": result["application"].applicant_name,
            "application_status": result["application"].status,
            "transaction_id": result["transaction"].transaction_id,
            "transaction_status": result["transaction"].transaction_status,
            "previous_status": result["transaction"].previous_status,
            "current_status": result["transaction"].current_status,
            "source_region": result["transaction"].source_region,
        }
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
