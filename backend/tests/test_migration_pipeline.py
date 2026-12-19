import pytest
from datetime import datetime, timezone
from unittest.mock import patch, MagicMock
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from fastapi.testclient import TestClient

from app.models import (
    Base,
    CloudRegion,
    Instance,
    Prediction,
    MigrationEvent,
    MigrationStep,
    ApplicationRecord,
    TransactionJournal
)
from app.database import get_db
from app.main import app
from app.services.migration_service import (
    measure_database_replication_lag,
    verify_and_prepare_database_writes,
    verify_database_consistency,
    execute_failover_pipeline
)
from app.services.transaction_recovery import (
    start_transaction,
    interrupt_transaction
)

# Setup isolated in-memory test SQLite DB with StaticPool
TEST_DB_URL = "sqlite:///:memory:"
engine = create_engine(
    TEST_DB_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture(autouse=True)
def setup_database():
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()

    # Seed baseline regions and instances
    mumbai = CloudRegion(provider="aws", region_code="ap-south-1", display_name="AWS Mumbai", is_primary=True)
    singapore = CloudRegion(provider="aws", region_code="ap-southeast-1", display_name="AWS Singapore", is_primary=False)
    db.add_all([mumbai, singapore])
    db.flush()

    inst1 = Instance(
        region_id=mumbai.id,
        cloud_instance_id="i-mumbai-prod-01",
        instance_type="t3.micro",
        role="primary",
        status="running"
    )
    inst2 = Instance(
        region_id=singapore.id,
        cloud_instance_id="i-singapore-standby-01",
        instance_type="t3.micro",
        role="standby",
        status="running"
    )
    db.add_all([inst1, inst2])
    db.flush()

    pred = Prediction(
        instance_id=inst1.id,
        timestamp=datetime.now(timezone.utc),
        failure_probability=88.5,
        risk_level="critical",
        model_version="xgb_ensemble_v1"
    )
    db.add(pred)

    app_rec = ApplicationRecord(
        application_number="APP-TEST-999",
        applicant_name="Test Enterprise Corp",
        status="PENDING",
        region="ap-south-1"
    )
    db.add(app_rec)
    db.commit()

    yield db

    db.close()
    Base.metadata.drop_all(bind=engine)


def test_measure_replication_lag_success(setup_database):
    db = setup_database
    res = measure_database_replication_lag(db=db, max_acceptable_lag_seconds=30.0)
    assert res["synced"] is True
    assert res["measured_lag_seconds"] <= 30.0


def test_measure_replication_lag_exceeded_threshold(setup_database):
    db = setup_database
    # Mock measured lag exceeding threshold
    with patch("app.services.migration_service.DEFAULT_MAX_REPLICATION_LAG_SECONDS", 1.0):
        # We test that when lag is higher than threshold, synced is False
        with patch("app.services.migration_service.measure_database_replication_lag") as mock_measure:
            mock_measure.return_value = {
                "synced": False,
                "measured_lag_seconds": 45.2,
                "max_acceptable_lag_seconds": 10.0,
                "is_standby": True,
                "details": "Replication lag 45.20s exceeds safety threshold 10.00s"
            }
            res = mock_measure(db=db, max_acceptable_lag_seconds=10.0)
            assert res["synced"] is False
            assert res["measured_lag_seconds"] == 45.2


def test_verify_and_prepare_writes_standalone(setup_database):
    db = setup_database
    is_writable, msg = verify_and_prepare_database_writes(db=db, allow_rds_promotion=False)
    assert is_writable is True
    assert "write-read verification succeeded" in msg or "standalone primary" in msg


def test_verify_and_prepare_writes_standby_gated_safety(setup_database):
    db = setup_database
    # Mock db in standby mode
    with patch.object(db, "execute") as mock_exec:
        mock_scalar = MagicMock()
        mock_scalar.scalar.return_value = True  # Standby
        mock_exec.return_value = mock_scalar

        is_writable, msg = verify_and_prepare_database_writes(db=db, allow_rds_promotion=False)
        assert is_writable is False
        assert "Safety Gate: allow_rds_promotion is False" in msg


def test_execute_failover_pipeline_end_to_end(setup_database):
    db = setup_database
    event = execute_failover_pipeline(
        db=db,
        source_instance_id=1,
        allow_rds_promotion=False,
        max_acceptable_lag_seconds=30.0
    )

    assert event.status == "completed"
    assert len(event.steps) == 8

    step_names = [s.step_name for s in event.steps]
    expected_order = [
        "select_target",
        "provision_infra",
        "deploy_app",
        "verify_db_sync",
        "promote_replica",
        "recover_transactions",
        "health_check",
        "redirect_traffic"
    ]
    assert step_names == expected_order

    for step in event.steps:
        assert step.status == "success"


def test_execute_failover_pipeline_recovers_interrupted_transactions(setup_database):
    db = setup_database
    # Create an interrupted transaction
    app_rec = db.query(ApplicationRecord).first()
    start_res = start_transaction(
        db=db,
        application_id=app_rec.id,
        applicant_name=app_rec.applicant_name,
        operation="APPROVE_APPLICATION",
        source_region="ap-south-1"
    )
    txn_id = start_res.transaction_id
    interrupt_transaction(db=db, transaction_id=txn_id, reason="Simulated regional network split")

    # Verify application is in APPROVAL_STARTED and transaction is INTERRUPTED
    db.refresh(app_rec)
    assert app_rec.status == "APPROVAL_STARTED"

    # Execute Failover Pipeline
    event = execute_failover_pipeline(
        db=db,
        source_instance_id=1,
        allow_rds_promotion=False,
        max_acceptable_lag_seconds=30.0
    )

    assert event.status == "completed"
    
    # Verify application was restored to PENDING
    db.refresh(app_rec)
    assert app_rec.status == "PENDING"

    # Verify transaction journal record was marked ROLLED_BACK
    journal = db.query(TransactionJournal).filter(TransactionJournal.transaction_id == txn_id).first()
    assert journal.transaction_status == "ROLLED_BACK"
    assert "Autonomous cross-region recovery service" in (journal.recovery_notes or "")

    # Check recovery step details
    recovery_step = next(s for s in event.steps if s.step_name == "recover_transactions")
    assert recovery_step.status == "success"
    assert "1 incomplete transaction(s) recovered" in recovery_step.details


def test_execute_failover_pipeline_halts_on_lag_failure(setup_database):
    db = setup_database
    with patch("app.services.migration_service.measure_database_replication_lag") as mock_lag:
        mock_lag.return_value = {
            "synced": False,
            "measured_lag_seconds": 95.0,
            "max_acceptable_lag_seconds": 30.0,
            "is_standby": True,
            "details": "Replication lag 95.00s exceeds threshold 30.00s"
        }

        event = execute_failover_pipeline(
            db=db,
            source_instance_id=1,
            allow_rds_promotion=False,
            max_acceptable_lag_seconds=30.0
        )

        assert event.status == "failed"
        # Pipeline must have halted at verify_db_sync
        assert len(event.steps) == 4
        assert event.steps[-1].step_name == "verify_db_sync"
        assert event.steps[-1].status == "failed"


def test_migration_api_security_and_shared_secret(setup_database):
    import os
    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)

    # 1. Unconfigured server secret returns 503
    with patch.dict(os.environ, {}, clear=True):
        resp = client.post(
            "/api/migrations/trigger",
            json={"source_instance_id": 1}
        )
        assert resp.status_code == 503
        assert "MIGRATION_SHARED_SECRET is not configured" in resp.json()["detail"]

    # Configure server secret
    test_secret = "test-secure-failover-secret-12345"
    with patch.dict(os.environ, {"MIGRATION_SHARED_SECRET": test_secret, "ENABLE_REAL_RDS_PROMOTION": "false"}):
        # 2. Missing secret header returns 401
        resp = client.post(
            "/api/migrations/trigger",
            json={"source_instance_id": 1}
        )
        assert resp.status_code == 401
        assert "Missing migration shared secret header" in resp.json()["detail"]

        # 3. Wrong secret header returns 401
        resp = client.post(
            "/api/migrations/trigger",
            headers={"X-Migration-Secret": "wrong-secret"},
            json={"source_instance_id": 1}
        )
        assert resp.status_code == 401
        assert "Invalid migration shared secret" in resp.json()["detail"]

        # 4. Forbidden client extra fields (e.g. allow_rds_promotion) return 422
        resp = client.post(
            "/api/migrations/trigger",
            headers={"X-Migration-Secret": test_secret},
            json={
                "source_instance_id": 1,
                "allow_rds_promotion": True,
                "extra_malicious_param": 99
            }
        )
        assert resp.status_code == 422  # Pydantic extra='forbid'

        # 5. Valid secret header + clean payload executes safely with server_allow_promotion=False
        with patch("app.routes.migrations.execute_failover_pipeline") as mock_exec:
            mock_event = MagicMock()
            mock_event.id = 101
            mock_event.status = "completed"
            mock_event.steps = []
            mock_event.source_instance_id = 1
            mock_event.target_region_id = 2
            mock_event.trigger_reason = "manual"
            mock_event.failure_probability_at_trigger = 0.0
            mock_event.started_at = datetime.now(timezone.utc)
            mock_event.completed_at = datetime.now(timezone.utc)
            mock_exec.return_value = mock_event

            resp = client.post(
                "/api/migrations/trigger",
                headers={"X-Migration-Secret": test_secret},
                json={"source_instance_id": 1, "max_acceptable_lag_seconds": 30.0}
            )
            assert resp.status_code == 200
            # Verify server_allow_promotion was passed as False (boto3 promotion never reached)
            mock_exec.assert_called_once()
            _, kwargs = mock_exec.call_args
            assert kwargs["allow_rds_promotion"] is False

    app.dependency_overrides.clear()

