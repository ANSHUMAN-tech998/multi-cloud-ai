import pytest
from datetime import datetime, timezone
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from fastapi.testclient import TestClient

from app.database import Base, get_db
from app.models import ApplicationRecord, TransactionJournal
from app.services import transaction_recovery as service
from app.main import app

# Setup in-memory SQLite database with StaticPool for deterministic, fast, isolated multi-threaded testing
TEST_DATABASE_URL = "sqlite:///:memory:"

engine = create_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)



@pytest.fixture(autouse=True)
def setup_database():
    """Re-creates fresh tables for each test case."""
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def db_session():
    """Provides an isolated database session for testing."""
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client():
    """FastAPI TestClient with overridden get_db dependency."""
    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()



# =====================================================================
# TEST 1: Normal Transaction Commit Flow
# =====================================================================
def test_normal_transaction_lifecycle(db_session):
    """
    Normal lifecycle:
    PENDING -> APPROVAL_STARTED -> APPROVED
    Transaction: IN_PROGRESS -> COMMITTED
    """
    # 1. Create Application
    app_record = service.create_application(
        db=db_session,
        applicant_name="Acme Corp",
        region="ap-south-1",
        details="Enterprise Cloud Account"
    )
    assert app_record.id is not None
    assert app_record.status == "PENDING"

    # 2. Start Approval Transaction
    txn = service.start_transaction(
        db=db_session,
        application_id=app_record.id,
        operation="APPROVE_APPLICATION",
        source_region="ap-south-1"
    )
    assert txn.transaction_id.startswith("TXN-")
    assert txn.transaction_status == "IN_PROGRESS"
    assert txn.previous_status == "PENDING"
    assert txn.current_status == "APPROVAL_STARTED"

    # Verify application status updated in DB
    refreshed_app = service.get_application(db_session, app_record.id)
    assert refreshed_app.status == "APPROVAL_STARTED"

    # 3. Complete Transaction
    completed_txn = service.complete_transaction(
        db=db_session,
        transaction_id=txn.transaction_id,
        final_status="APPROVED"
    )
    assert completed_txn.transaction_status == "COMMITTED"
    assert completed_txn.current_status == "APPROVED"
    assert completed_txn.completed_at is not None

    # Verify application state in DB
    final_app = service.get_application(db_session, app_record.id)
    assert final_app.status == "APPROVED"


# =====================================================================
# TEST 2: Interrupted Transaction
# =====================================================================
def test_interrupted_transaction(db_session):
    """
    Interruption scenario:
    PENDING -> APPROVAL_STARTED -> Regional Crash / Network Interruption
    Transaction: IN_PROGRESS -> INTERRUPTED
    """
    app_record = service.create_application(db=db_session, applicant_name="Beta Logistics")
    txn = service.start_transaction(db=db_session, application_id=app_record.id)

    assert txn.transaction_status == "IN_PROGRESS"
    assert app_record.status == "APPROVAL_STARTED"

    # Simulate interruption
    interrupted_txn = service.interrupt_transaction(
        db=db_session,
        transaction_id=txn.transaction_id,
        reason="Mumbai EC2 instance crash during failover"
    )

    assert interrupted_txn.transaction_status == "INTERRUPTED"
    assert "Mumbai EC2 instance crash" in interrupted_txn.details

    # Application record remains in APPROVAL_STARTED until recovery is run
    refreshed_app = service.get_application(db_session, app_record.id)
    assert refreshed_app.status == "APPROVAL_STARTED"


# =====================================================================
# TEST 3: Compensating Rollback & Recovery
# =====================================================================
def test_recovery_restores_consistent_state(db_session):
    """
    Recovery scenario:
    INTERRUPTED -> ROLLED_BACK
    Application: APPROVAL_STARTED -> Restored to PENDING
    """
    app_record = service.create_application(db=db_session, applicant_name="Gamma FinTech")
    txn = service.start_transaction(db=db_session, application_id=app_record.id)
    service.interrupt_transaction(db=db_session, transaction_id=txn.transaction_id, reason="Network partition")

    # Run recovery
    recovery_result = service.recover_interrupted_transactions(db=db_session)

    assert recovery_result["status"] == "success"
    assert recovery_result["recovered_count"] == 1

    recovered_txn = service.get_transaction(db_session, txn.transaction_id)
    assert recovered_txn.transaction_status == "ROLLED_BACK"
    assert recovered_txn.current_status == "PENDING"
    assert recovered_txn.recovery_notes is not None
    assert recovered_txn.completed_at is not None

    # Application state must be reverted to PENDING
    refreshed_app = service.get_application(db_session, app_record.id)
    assert refreshed_app.status == "PENDING"


# =====================================================================
# TEST 4: Committed Transaction Cannot Be Rolled Back
# =====================================================================
def test_committed_transaction_cannot_be_rolled_back(db_session):
    """
    ACID rule: A committed transaction must NEVER be rolled back by the recovery service.
    """
    app_record = service.create_application(db=db_session, applicant_name="Delta Systems")
    txn = service.start_transaction(db=db_session, application_id=app_record.id)
    service.complete_transaction(db=db_session, transaction_id=txn.transaction_id, final_status="APPROVED")

    # Direct rollback attempt on COMMITTED transaction must raise ValueError
    with pytest.raises(ValueError, match="Refusing rollback: Transaction '.*' was already COMMITTED"):
        service.rollback_transaction(db=db_session, transaction_id=txn.transaction_id)

    # Batch recovery must ignore COMMITTED transactions
    batch_result = service.recover_interrupted_transactions(db=db_session)
    assert batch_result["recovered_count"] == 0

    # Application must remain APPROVED
    refreshed_app = service.get_application(db_session, app_record.id)
    assert refreshed_app.status == "APPROVED"


# =====================================================================
# TEST 5: Idempotent Recovery
# =====================================================================
def test_recovery_idempotency(db_session):
    """
    Idempotency: Running recovery multiple times does not duplicate rollbacks or corrupt data.
    """
    app_record = service.create_application(db=db_session, applicant_name="Epsilon Energy")
    txn = service.start_transaction(db=db_session, application_id=app_record.id)
    service.interrupt_transaction(db=db_session, transaction_id=txn.transaction_id)

    # 1st Run: Recovers 1 transaction
    result_1 = service.recover_interrupted_transactions(db=db_session)
    assert result_1["recovered_count"] == 1

    # Verify ROLLED_BACK
    recovered_txn = service.get_transaction(db_session, txn.transaction_id)
    assert recovered_txn.transaction_status == "ROLLED_BACK"

    # 2nd Run: Should find 0 transactions to recover, leaving everything clean and unchanged
    result_2 = service.recover_interrupted_transactions(db=db_session)
    assert result_2["recovered_count"] == 0

    # 3rd Run via direct rollback_transaction call: Should return cleanly without modifying state
    direct_run = service.rollback_transaction(db=db_session, transaction_id=txn.transaction_id)
    assert direct_run.transaction_status == "ROLLED_BACK"

    # Application status remains PENDING
    refreshed_app = service.get_application(db_session, app_record.id)
    assert refreshed_app.status == "PENDING"


# =====================================================================
# TEST 6: Atomic Database Operations & Rollback on Error
# =====================================================================
def test_atomic_transaction_rollback_on_failure(db_session):
    """
    Verifies that if an error occurs during transaction processing,
    changes are cleanly rolled back by PostgreSQL/SQLAlchemy.
    """
    app_record = service.create_application(db=db_session, applicant_name="Zeta Healthcare")

    # Attempting to start transaction on non-existent application must raise ValueError and commit nothing
    with pytest.raises(ValueError):
        service.start_transaction(db=db_session, application_id=999999)

    # Ensure no orphan transactions were written
    txns = service.list_transactions(db=db_session)
    assert len(txns) == 0

    # Verify original application is still PENDING
    refreshed = service.get_application(db_session, app_record.id)
    assert refreshed.status == "PENDING"


# =====================================================================
# TEST 7: FastAPI Endpoints Integration
# =====================================================================
def test_api_endpoints_integration(client):
    """
    Tests the complete end-to-end REST API workflow.
    """
    # 1. Create Application
    res = client.post("/api/transactions/applications/create", json={"applicant_name": "ABC Pvt Ltd"})
    assert res.status_code == 201
    app_data = res.json()
    app_id = app_data["id"]
    assert app_data["status"] == "PENDING"

    # 2. Start Transaction
    res = client.post("/api/transactions/start", json={"application_id": app_id, "operation": "APPROVE_APPLICATION"})
    assert res.status_code == 200
    txn_data = res.json()
    txn_id = txn_data["transaction_id"]
    assert txn_data["transaction_status"] == "IN_PROGRESS"

    # 3. Simulate Interruption
    res = client.post("/api/transactions/interrupt", json={"transaction_id": txn_id, "reason": "Simulated EC2 failure"})
    assert res.status_code == 200
    assert res.json()["transaction_status"] == "INTERRUPTED"

    # 4. Run Recovery Endpoint
    res = client.post("/api/recovery/run", json={})
    assert res.status_code == 200
    recovery_data = res.json()
    assert recovery_data["status"] == "success"
    assert recovery_data["recovered_count"] == 1

    # 5. Check Transaction Detail
    res = client.get(f"/api/transactions/{txn_id}")
    assert res.status_code == 200
    assert res.json()["transaction_status"] == "ROLLED_BACK"

    # 6. Test Demo Simulation Endpoint
    sim_res = client.post("/api/recovery/simulate-failure", json={"applicant_name": "Demo Simulation Corp"})
    assert sim_res.status_code == 200
    sim_data = sim_res.json()
    assert sim_data["status"] == "success"
    assert sim_data["transaction_status"] == "INTERRUPTED"
    assert sim_data["application_status"] == "APPROVAL_STARTED"

    # 7. Recover the simulated failure
    rec_res = client.post("/api/recovery/run", json={})
    assert rec_res.status_code == 200
    assert rec_res.json()["recovered_count"] == 1
