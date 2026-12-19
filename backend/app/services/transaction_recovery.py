import uuid
import logging
from datetime import datetime, timezone
from typing import List, Optional, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.models import ApplicationRecord, TransactionJournal

logger = logging.getLogger(__name__)


def generate_transaction_id() -> str:
    """Generates a readable, unique transaction identifier (e.g., TXN-9F2B81A4)."""
    return f"TXN-{uuid.uuid4().hex[:8].upper()}"


def generate_application_number() -> str:
    """Generates a standard application number (e.g., APP-2026-0042)."""
    return f"APP-{datetime.now(timezone.utc).year}-{uuid.uuid4().hex[:4].upper()}"


# =====================================================================
# BUSINESS APPLICATION HELPERS
# =====================================================================

def create_application(
    db: Session,
    applicant_name: str,
    application_number: Optional[str] = None,
    region: str = "ap-south-1",
    details: Optional[str] = None
) -> ApplicationRecord:
    """Creates a new business application record in PENDING status."""
    now = datetime.now(timezone.utc)
    app_num = application_number or generate_application_number()

    app_record = ApplicationRecord(
        application_number=app_num,
        applicant_name=applicant_name,
        status="PENDING",
        region=region,
        details=details or f"Application created for {applicant_name}",
        created_at=now,
        updated_at=now,
    )
    db.add(app_record)
    db.commit()
    db.refresh(app_record)
    logger.info(f"[Application Created] ID: {app_record.id}, Number: {app_record.application_number}, Status: {app_record.status}")
    return app_record


def get_application(db: Session, application_id: int) -> Optional[ApplicationRecord]:
    """Retrieves an application record by its database ID."""
    return db.query(ApplicationRecord).filter(ApplicationRecord.id == application_id).first()


def list_applications(db: Session, limit: int = 50) -> List[ApplicationRecord]:
    """Lists business applications ordered by newest first."""
    return db.query(ApplicationRecord).order_by(desc(ApplicationRecord.created_at)).limit(limit).all()


# =====================================================================
# TRANSACTION JOURNAL & STATE MACHINE OPERATIONS
# =====================================================================

def get_transaction(db: Session, transaction_id: str) -> Optional[TransactionJournal]:
    """Retrieves a transaction journal entry by its unique transaction UUID."""
    return db.query(TransactionJournal).filter(TransactionJournal.transaction_id == transaction_id).first()


def list_transactions(db: Session, limit: int = 50) -> List[TransactionJournal]:
    """Lists transaction journal entries ordered by newest first."""
    return db.query(TransactionJournal).order_by(desc(TransactionJournal.created_at)).limit(limit).all()


def start_transaction(
    db: Session,
    application_id: Optional[int] = None,
    applicant_name: Optional[str] = None,
    operation: str = "APPROVE_APPLICATION",
    source_region: str = "ap-south-1",
    details: Optional[str] = None
) -> TransactionJournal:
    """
    Atomically initiates a business transaction:
    1. Validates that the application exists (or auto-provisions if application_id is omitted or demo applicant specified).
    2. Updates application state: PENDING -> APPROVAL_STARTED.
    3. Records a TransactionJournal entry with transaction_status = IN_PROGRESS.
    4. Commits both updates atomically to PostgreSQL.
    """
    app_record = None
    if application_id is not None:
        app_record = get_application(db, application_id)
        if not app_record:
            # If a specific application_id was requested but does not exist
            if applicant_name:
                app_record = create_application(
                    db=db,
                    applicant_name=applicant_name,
                    region=source_region,
                    details="Enterprise Application Record"
                )
            else:
                raise ValueError(f"Application ID {application_id} not found.")
    else:
        app_record = create_application(
            db=db,
            applicant_name=applicant_name or "ABC Pvt Ltd",
            region=source_region,
            details="Enterprise Application Record"
        )

    # Check for active in-progress transaction
    active_txn = (
        db.query(TransactionJournal)
        .filter(
            TransactionJournal.application_id == app_record.id,
            TransactionJournal.transaction_status.in_(["IN_PROGRESS", "INTERRUPTED"])
        )
        .first()
    )


    if active_txn:
        raise ValueError(
            f"An active transaction ({active_txn.transaction_id}) is already in state '{active_txn.transaction_status}' for this application."
        )

    previous_status = app_record.status
    target_status = "APPROVAL_STARTED"

    txn_id = generate_transaction_id()
    now = datetime.now(timezone.utc)

    try:
        # Atomic business state update + journal recording
        app_record.status = target_status
        app_record.updated_at = now

        journal_entry = TransactionJournal(
            transaction_id=txn_id,
            application_id=app_record.id,
            operation=operation,
            previous_status=previous_status,
            current_status=target_status,
            transaction_status="IN_PROGRESS",
            source_region=source_region,
            details=details or f"Started {operation} on application {app_record.application_number} in {source_region}",
            created_at=now,
        )
        db.add(journal_entry)
        db.commit()
        db.refresh(journal_entry)
        db.refresh(app_record)

        logger.info(
            f"[Transaction Started] TXN: {txn_id}, App: {app_record.id}, "
            f"Status: {previous_status} -> {target_status}, Journal Status: IN_PROGRESS"
        )
        return journal_entry
    except Exception as e:
        db.rollback()
        logger.error(f"[Transaction Start Failed] Rollback executed. Error: {e}")
        raise


def complete_transaction(
    db: Session,
    transaction_id: str,
    final_status: str = "APPROVED",
    details: Optional[str] = None
) -> TransactionJournal:
    """
    Atomically completes an in-progress transaction:
    1. Validates that the transaction exists and is currently IN_PROGRESS.
    2. Updates application state: APPROVAL_STARTED -> APPROVED (or specified final_status).
    3. Updates TransactionJournal: transaction_status = COMMITTED, completed_at = now().
    4. Commits both updates atomically to PostgreSQL.
    """
    journal_entry = get_transaction(db, transaction_id)
    if not journal_entry:
        raise ValueError(f"Transaction '{transaction_id}' not found.")

    if journal_entry.transaction_status != "IN_PROGRESS":
        raise ValueError(
            f"Cannot complete transaction '{transaction_id}'; current transaction status is '{journal_entry.transaction_status}', expected 'IN_PROGRESS'."
        )

    app_record = get_application(db, journal_entry.application_id)
    if not app_record:
        raise ValueError(f"Associated application ID {journal_entry.application_id} not found.")

    now = datetime.now(timezone.utc)

    try:
        # Atomic update
        app_record.status = final_status
        app_record.updated_at = now

        journal_entry.current_status = final_status
        journal_entry.transaction_status = "COMMITTED"
        journal_entry.completed_at = now
        if details:
            journal_entry.details = details

        db.commit()
        db.refresh(journal_entry)
        db.refresh(app_record)

        logger.info(
            f"[Transaction Completed] TXN: {transaction_id}, App: {app_record.id}, "
            f"App Status: {final_status}, Journal Status: COMMITTED"
        )
        return journal_entry
    except Exception as e:
        db.rollback()
        logger.error(f"[Transaction Complete Failed] Rollback executed. Error: {e}")
        raise


def interrupt_transaction(
    db: Session,
    transaction_id: str,
    reason: str = "Simulated regional interruption/EC2 crash"
) -> TransactionJournal:
    """
    Marks an in-progress transaction as INTERRUPTED (used by anomaly detection and simulation).
    """
    journal_entry = get_transaction(db, transaction_id)
    if not journal_entry:
        raise ValueError(f"Transaction '{transaction_id}' not found.")

    if journal_entry.transaction_status not in ["IN_PROGRESS"]:
        raise ValueError(
            f"Cannot interrupt transaction '{transaction_id}'; current status is '{journal_entry.transaction_status}', expected 'IN_PROGRESS'."
        )

    try:
        journal_entry.transaction_status = "INTERRUPTED"
        journal_entry.details = f"{journal_entry.details or ''} | Interruption: {reason}".strip(" |")
        db.commit()
        db.refresh(journal_entry)

        logger.warning(f"[Transaction Interrupted] TXN: {transaction_id}, Reason: {reason}")
        return journal_entry
    except Exception as e:
        db.rollback()
        logger.error(f"[Transaction Interrupt Failed] Rollback executed. Error: {e}")
        raise


def rollback_transaction(
    db: Session,
    transaction_id: str,
    reason: str = "Compensating rollback applied"
) -> TransactionJournal:
    """
    Executes a compensating rollback for an unfinished transaction:
    - If already ROLLED_BACK: returns cleanly (idempotent).
    - If COMMITTED: refuses rollback (committed business transactions cannot be rolled back).
    - If IN_PROGRESS or INTERRUPTED:
        1. Restores application status back to `previous_status` (e.g. PENDING).
        2. Sets transaction_status = ROLLED_BACK.
        3. Sets completed_at = now() and stores recovery notes.
        4. Commits atomically.
    """
    journal_entry = get_transaction(db, transaction_id)
    if not journal_entry:
        raise ValueError(f"Transaction '{transaction_id}' not found.")

    # Idempotent check
    if journal_entry.transaction_status == "ROLLED_BACK":
        logger.info(f"[Idempotent Rollback] TXN {transaction_id} is already ROLLED_BACK. No action taken.")
        return journal_entry

    if journal_entry.transaction_status == "COMMITTED":
        raise ValueError(
            f"Refusing rollback: Transaction '{transaction_id}' was already COMMITTED. "
            f"PostgreSQL ACID transactions that committed cannot be rolled back after migration."
        )

    if journal_entry.transaction_status not in ["IN_PROGRESS", "INTERRUPTED"]:
        raise ValueError(f"Invalid transaction status '{journal_entry.transaction_status}' for rollback.")

    app_record = get_application(db, journal_entry.application_id)
    if not app_record:
        raise ValueError(f"Associated application ID {journal_entry.application_id} not found.")

    now = datetime.now(timezone.utc)
    restored_status = journal_entry.previous_status

    try:
        # Atomic compensating operation
        app_record.status = restored_status
        app_record.updated_at = now

        journal_entry.current_status = restored_status
        journal_entry.transaction_status = "ROLLED_BACK"
        journal_entry.recovery_notes = reason
        journal_entry.completed_at = now

        db.commit()
        db.refresh(journal_entry)
        db.refresh(app_record)

        logger.info(
            f"[Compensating Rollback Applied] TXN: {transaction_id}, "
            f"App: {app_record.id}, Restored Status: {restored_status}, Journal Status: ROLLED_BACK"
        )
        return journal_entry
    except Exception as e:
        db.rollback()
        logger.error(f"[Compensating Rollback Failed] Rollback executed. Error: {e}")
        raise


def recover_interrupted_transactions(
    db: Session,
    source_region: Optional[str] = None
) -> Dict[str, Any]:
    """
    Scans the transaction journal for unfinished transactions (IN_PROGRESS or INTERRUPTED)
    and applies idempotent compensating rollbacks to restore application consistency.
    """
    query = db.query(TransactionJournal).filter(
        TransactionJournal.transaction_status.in_(["IN_PROGRESS", "INTERRUPTED"])
    )
    if source_region:
        query = query.filter(TransactionJournal.source_region == source_region)

    pending_txns = query.all()
    recovered_list = []

    for txn in pending_txns:
        try:
            recovered_txn = rollback_transaction(
                db=db,
                transaction_id=txn.transaction_id,
                reason="Autonomous cross-region recovery service: restored consistent state post-failover"
            )
            recovered_list.append(recovered_txn)
        except Exception as e:
            logger.error(f"Failed to recover transaction {txn.transaction_id}: {e}")

    now = datetime.now(timezone.utc)
    return {
        "status": "success",
        "recovered_count": len(recovered_list),
        "recovered_transactions": recovered_list,
        "message": f"Successfully recovered {len(recovered_list)} interrupted transaction(s).",
        "timestamp": now,
    }


# =====================================================================
# SAFE DEMO SIMULATION
# =====================================================================

def simulate_regional_failure(
    db: Session,
    application_id: Optional[int] = None,
    applicant_name: str = "ABC Pvt Ltd",
    source_region: str = "ap-south-1"
) -> Dict[str, Any]:
    """
    Safe demo workflow simulation:
    1. Creates/finds a demo application record (e.g. 'ABC Pvt Ltd' in PENDING).
    2. Starts an approval transaction (PENDING -> APPROVAL_STARTED, IN_PROGRESS).
    3. Simulates a regional failure / EC2 crash by marking the transaction as INTERRUPTED.
    NOTE: Does NOT touch AWS infrastructure or terminate actual EC2 instances.
    """
    # 1. Get or create application
    if application_id:
        app_record = get_application(db, application_id)
        if not app_record:
            raise ValueError(f"Application ID {application_id} not found.")
    else:
        # Find or create demo application
        app_record = (
            db.query(ApplicationRecord)
            .filter(ApplicationRecord.applicant_name == applicant_name)
            .order_by(desc(ApplicationRecord.created_at))
            .first()
        )
        if not app_record or app_record.status != "PENDING":
            app_record = create_application(
                db=db,
                applicant_name=applicant_name,
                region=source_region,
                details="Enterprise Loan Approval Application"
            )

    # 2. Reset app status to PENDING if needed
    if app_record.status != "PENDING":
        app_record.status = "PENDING"
        db.commit()
        db.refresh(app_record)

    # 3. Start approval operation
    txn = start_transaction(
        db=db,
        application_id=app_record.id,
        operation="APPROVE_APPLICATION",
        source_region=source_region,
        details=f"Approval started in {source_region} for {app_record.applicant_name}"
    )

    # 4. Simulate Mumbai region failure / EC2 crash
    interrupted_txn = interrupt_transaction(
        db=db,
        transaction_id=txn.transaction_id,
        reason="[DEMO SIMULATION] Mumbai EC2 node failure / network timeout before transaction commit"
    )

    return {
        "status": "interrupted",
        "application": app_record,
        "transaction": interrupted_txn,
        "message": (
            f"Simulation active: Application '{app_record.applicant_name}' is in APPROVAL_STARTED. "
            f"Transaction '{interrupted_txn.transaction_id}' is INTERRUPTED. Ready for recovery."
        )
    }
