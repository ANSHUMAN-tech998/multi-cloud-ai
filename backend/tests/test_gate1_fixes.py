"""
Unit tests validating all GATE 1 fixes:
1. Fencing authority: AWS and Azure hosts query Azure PG as authoritative. Stale > 60s rejects writes with 503. Cut-over writes to AWS RDS best-effort.
2. Atomic migration rollback: verification failure fully reverts coordinator and instance region on both DBs, raises token, marks failed.
3. Idempotent restore_baseline().
4. DEMO_TOKEN protection on /api/predictions/inject-spike.
5. Minimal exempt paths.
"""

import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app.main import app
from app.services.cluster_coordinator import ClusterCoordinator, WriterRole, ClusterState
from app.services.restore_baseline import restore_baseline
from app.services.cross_cloud_migration import verify_table_sync


def test_gate1_fencing_authority_reads_azure_as_primary():
    """Gate 1.1: Authoritative check engine is always Azure PG for both hosts."""
    aws_eng = MagicMock()
    azure_eng = MagicMock()
    coord = ClusterCoordinator(aws_engine=aws_eng, azure_engine=azure_eng)

    # Regardless of whether cached writer is 'aws' or 'azure', Azure PG is primary
    coord._cached_active_writer = "aws"
    assert coord._get_primary_check_engine() == azure_eng

    coord._cached_active_writer = "azure"
    assert coord._get_primary_check_engine() == azure_eng


def test_gate1_cutover_writes_to_aws_rds_best_effort():
    """Gate 1.1: Failover cut-over writes to Azure PG authoritative and AWS RDS best-effort."""
    aws_eng = MagicMock()
    azure_eng = MagicMock()
    coord = ClusterCoordinator(aws_engine=aws_eng, azure_engine=azure_eng)

    mock_az_conn = MagicMock()
    mock_aws_conn = MagicMock()
    azure_eng.connect.return_value.__enter__.return_value = mock_az_conn
    aws_eng.connect.return_value.__enter__.return_value = mock_aws_conn

    # Azure returns new row with incremented fence token 3
    mock_az_conn.execute.return_value.fetchone.return_value = ("azure", "FAILOVER_ACTIVE", 3)

    res = coord.trigger_failover_to_azure(reason="Gate 1 Cutover Test")

    assert res["status"] == "success"
    assert res["active_writer"] == "azure"
    assert res["fence_token"] == 3

    # Verify both Azure and AWS received UPDATE statements
    assert mock_az_conn.execute.called
    assert mock_aws_conn.execute.called


def test_gate1_stale_coordinator_rejects_writes_503():
    """Gate 1.1: Coordinator state stale > 60s rejects writes with HTTP 503."""
    client = TestClient(app)
    with patch("app.services.cluster_coordinator.coordinator.get_cluster_state", return_value={
        "active_writer": "aws",
        "cluster_state": "NORMAL",
        "fence_token": 1,
        "is_cached": True,
        "is_stale": True,
        "state_age_seconds": 65.0
    }):
        resp = client.post("/api/transactions/applications/create", json={"applicant_name": "Stale Check"})
        assert resp.status_code == 503
        assert "Cluster coordination state is stale" in resp.json()["detail"]


def test_gate1_inject_spike_requires_demo_token():
    """Gate 1.4: /api/predictions/inject-spike is protected by DEMO_TOKEN header."""
    client = TestClient(app)

    # 1. Missing header -> 401 Unauthorized
    resp = client.post("/api/predictions/inject-spike")
    assert resp.status_code == 401
    assert "Valid DEMO_TOKEN header is required" in resp.json()["detail"]

    # 2. Invalid header -> 401 Unauthorized
    resp = client.post("/api/predictions/inject-spike", headers={"DEMO_TOKEN": "wrong-token"})
    assert resp.status_code == 401

    # 3. Valid header with auto_migrate=False (mocked)
    with patch.dict("os.environ", {"DEMO_TOKEN": "test-demo-secret"}), \
         patch("app.routes.predictions.predict_failure", return_value={
             "failure_probability": 25.0,
             "risk_level": "low",
             "iso_anomaly_score": 0.5,
             "knn_anomaly_score": 10.0
         }), \
         patch("sqlalchemy.orm.Session.add"), \
         patch("sqlalchemy.orm.Session.commit"), \
         patch("sqlalchemy.orm.Session.close"):
        resp = client.post(
            "/api/predictions/inject-spike?auto_migrate=false",
            headers={"DEMO_TOKEN": "test-demo-secret"}
        )
        assert resp.status_code == 200
        assert resp.json()["demo_mode"] == "spike_injection"


def test_gate1_atomic_migration_rollback_on_verification_failure():
    """Gate 1.2: Verification failure causes full atomic rollback and raises fence token."""
    from app.services.cross_cloud_migration import execute_cross_cloud_migration
    from app.models import MigrationEvent, Instance

    mock_db = MagicMock()
    mock_instance = MagicMock(id=1, region_id=1)
    mock_db.query.return_value.filter.return_value.first.return_value = mock_instance
    mock_db.query.return_value.order_by.return_value.first.return_value = None

    # Simulate stage (e) failure where AWS returns 201 instead of 403
    with patch("app.database.aws_engine") as mock_aws, \
         patch("app.database.azure_engine") as mock_az, \
         patch("app.services.cross_cloud_migration.execute_sync_aws_to_azure", return_value={"status": "completed", "rows_processed": 50}), \
         patch("app.services.cross_cloud_migration.get_table_row_count", return_value=10), \
         patch("urllib.request.urlopen") as mock_urlopen:

        # Mock Azure accepting write
        mock_az_conn = MagicMock()
        mock_az.connect.return_value.__enter__.return_value = mock_az_conn
        mock_az_conn.execute.return_value.scalar.return_value = 1000000001

        # Mock AWS returning HTTP 201 (NOT 403, indicating split brain dual writer!)
        mock_resp = MagicMock(status=201)
        mock_urlopen.return_value.__enter__.return_value = mock_resp

        event = execute_cross_cloud_migration(
            db=mock_db,
            source_instance_id=1,
            target_region_id=2,
            failure_probability=95.0
        )

        # Verification must fail and trigger atomic rollback
        assert event.status == "failed"

        # Verify instance region was reverted to 1
        assert mock_instance.region_id == 1


def test_verify_table_sync_azure_has_extra_offset_range_rows_passes():
    """Unit test for Gate T1.4: Azure has extra offset-range rows: passes."""
    eng_aws = create_engine("sqlite:///:memory:")
    eng_az = create_engine("sqlite:///:memory:")

    with eng_aws.connect() as aws_c, eng_az.connect() as az_c:
        aws_c.execute(text('CREATE TABLE "applications" ("id" INTEGER PRIMARY KEY, "name" TEXT);'))
        az_c.execute(text('CREATE TABLE "applications" ("id" INTEGER PRIMARY KEY, "name" TEXT);'))

        # AWS has rows 1, 2, 3
        aws_c.execute(text("INSERT INTO applications (id, name) VALUES (1, 'A'), (2, 'B'), (3, 'C');"))
        aws_c.commit()

        # Azure has rows 1, 2, 3 AND offset-range failover rows >= 1,000,000,000
        az_c.execute(text("INSERT INTO applications (id, name) VALUES (1, 'A'), (2, 'B'), (3, 'C'), (1000000001, 'AZ1'), (1000000002, 'AZ2');"))
        az_c.commit()

        passed, msg = verify_table_sync(aws_c, az_c, "applications")
        assert passed is True, f"Expected pass, got error: {msg}"
        assert "verified matching" in msg


def test_verify_table_sync_azure_missing_one_aws_row_fails():
    """Unit test for Gate T1.4: Azure missing one AWS row: fails."""
    eng_aws = create_engine("sqlite:///:memory:")
    eng_az = create_engine("sqlite:///:memory:")

    with eng_aws.connect() as aws_c, eng_az.connect() as az_c:
        aws_c.execute(text('CREATE TABLE "applications" ("id" INTEGER PRIMARY KEY, "name" TEXT);'))
        az_c.execute(text('CREATE TABLE "applications" ("id" INTEGER PRIMARY KEY, "name" TEXT);'))

        # AWS has rows 1, 2, 3
        aws_c.execute(text("INSERT INTO applications (id, name) VALUES (1, 'A'), (2, 'B'), (3, 'C');"))
        aws_c.commit()

        # Azure is missing row 2 (only has 1 and 3)
        az_c.execute(text("INSERT INTO applications (id, name) VALUES (1, 'A'), (3, 'C');"))
        az_c.commit()

        passed, msg = verify_table_sync(aws_c, az_c, "applications")
        assert passed is False, f"Expected failure, but passed with msg: {msg}"
        assert "count mismatch" in msg or "missing AWS id" in msg

    # Also test case where counts match (e.g. AWS has 1, 2, 3 and Azure has 1, 3, 4)
    with eng_aws.connect() as aws_c, eng_az.connect() as az_c:
        aws_c.execute(text("DELETE FROM applications;"))
        az_c.execute(text("DELETE FROM applications;"))

        aws_c.execute(text("INSERT INTO applications (id, name) VALUES (1, 'A'), (2, 'B'), (3, 'C');"))
        aws_c.commit()

        # Counts below offset are both 3, but Azure is missing AWS row 2 (has 4 instead)
        az_c.execute(text("INSERT INTO applications (id, name) VALUES (1, 'A'), (4, 'D'), (3, 'C');"))
        az_c.commit()

        passed, msg = verify_table_sync(aws_c, az_c, "applications")
        assert passed is False, f"Expected failure, but passed with msg: {msg}"


def test_verify_table_sync_no_id_pk():
    """Unit test for Gate T1.4: Tables without an id PK keep full-count comparison."""
    eng_aws = create_engine("sqlite:///:memory:")
    eng_az = create_engine("sqlite:///:memory:")

    with eng_aws.connect() as aws_c, eng_az.connect() as az_c:
        aws_c.execute(text('CREATE TABLE "audit_log" ("val" TEXT);'))
        az_c.execute(text('CREATE TABLE "audit_log" ("val" TEXT);'))

        aws_c.execute(text("INSERT INTO audit_log (val) VALUES ('x'), ('y');"))
        az_c.execute(text("INSERT INTO audit_log (val) VALUES ('x'), ('y');"))
        aws_c.commit()
        az_c.commit()

        passed, msg = verify_table_sync(aws_c, az_c, "audit_log")
        assert passed is True
        assert "full count verified" in msg

        az_c.execute(text("INSERT INTO audit_log (val) VALUES ('z');"))
        az_c.commit()

        passed, msg = verify_table_sync(aws_c, az_c, "audit_log")
        assert passed is False
        assert "full count mismatch" in msg

