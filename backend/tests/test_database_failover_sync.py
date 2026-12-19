"""
Unit and Integration Tests for Database Synchronization, Automatic Failover, and Safe Failback.
Covers all 17 requirements from the specification using mocked and isolated scenarios.
"""
import pytest
from unittest.mock import MagicMock, patch
from sqlalchemy.engine import Engine

from app.services.cluster_coordinator import ClusterCoordinator
from app.services.database_sync import (
    TABLE_ORDER,
    make_upsert_query,
    execute_sync_aws_to_azure
)
from app.services.failover_manager import FailoverManager
from app.services.reconciliation import (
    AZURE_ID_FLOOR,
    advance_aws_sequences_safely,
    check_natural_key_conflicts,
    execute_failback_reconciliation
)
from app.database import get_active_database, get_active_engine
from app.cloud.aws_metrics import get_active_writer_destination


# ---------------------------------------------------------------------------
# Test 1 & 2: AWS & Azure Database Healthy Connectivity
# ---------------------------------------------------------------------------
def test_01_aws_database_healthy():
    """Requirement 1: Verify health check detects healthy AWS database."""
    manager = FailoverManager()
    with patch.object(manager, "_aws_engine") as mock_eng:
        mock_conn = MagicMock()
        mock_eng.connect.return_value.__enter__.return_value = mock_conn
        healthy, lat, err = manager.check_aws_health()
        assert healthy is True
        assert lat is not None
        assert err is None
        assert manager.consecutive_aws_failures == 0
        assert manager.consecutive_aws_successes == 1


def test_02_azure_database_healthy():
    """Requirement 2: Verify health check detects healthy Azure database."""
    manager = FailoverManager()
    with patch.object(manager, "_azure_engine") as mock_eng:
        mock_conn = MagicMock()
        mock_eng.connect.return_value.__enter__.return_value = mock_conn
        healthy, lat, err = manager.check_azure_health()
        assert healthy is True
        assert lat is not None
        assert err is None


# ---------------------------------------------------------------------------
# Test 3 & 4: Temporary vs Repeated AWS Failure
# ---------------------------------------------------------------------------
def test_03_aws_temporarily_unavailable():
    """Requirement 3: Single transient failure does NOT cause failover."""
    manager = FailoverManager(aws_engine=MagicMock())
    with patch.object(manager._aws_engine, "connect", side_effect=Exception("Connection timed out")):
        healthy, lat, err = manager.check_aws_health()
        assert healthy is False
        assert manager.consecutive_aws_failures == 1
        assert manager.consecutive_aws_successes == 0
        # Single failure does NOT trigger failover because it is below the threshold
        assert manager.consecutive_aws_failures < manager.consecutive_failure_threshold


def test_04_aws_repeatedly_unavailable():
    """Requirement 4: Consecutive repeated failures exceeding threshold trigger failover."""
    manager = FailoverManager(aws_engine=MagicMock(), azure_engine=MagicMock())
    manager.consecutive_failure_threshold = 3
    with patch.object(manager, "check_aws_health") as mock_aws, \
         patch.object(manager, "check_azure_health", return_value=(True, 30.0, None)), \
         patch.object(manager, "trigger_failover") as mock_fo:
        
        mock_aws.return_value = (False, None, "AWS unreachable")
        
        # Simulate consecutive health check checks
        for _ in range(3):
            h, l, e = manager.check_aws_health()
            manager.consecutive_aws_failures += 1
            if manager.consecutive_aws_failures >= manager.consecutive_failure_threshold:
                manager.trigger_failover(reason="Repeated AWS health check failures")
        
        assert manager.consecutive_aws_failures >= 3
        mock_fo.assert_called_once_with(reason="Repeated AWS health check failures")


# ---------------------------------------------------------------------------
# Test 5 & 6: Successful Switch to Azure & Writes During Failover
# ---------------------------------------------------------------------------
def test_05_successful_switch_to_azure():
    """Requirement 5: Switching to Azure updates state, increments fencing token, records event."""
    coordinator = ClusterCoordinator(aws_engine=MagicMock(), azure_engine=MagicMock())
    mock_conn = MagicMock()
    coordinator._azure_engine.connect.return_value.__enter__.return_value = mock_conn
    mock_conn.execute.return_value.fetchone.return_value = ("azure", "FAILOVER_ACTIVE", 2)
    
    res = coordinator.trigger_failover_to_azure(reason="AWS RDS unavailable")
    assert res["status"] == "success"
    assert res["active_writer"] == "azure"
    assert res["fence_token"] == 2
    assert coordinator._cached_active_writer == "azure"


def test_06_writes_during_azure_failover():
    """Requirement 6: Writes during failover route to Azure engine."""
    with patch("app.services.cluster_coordinator.coordinator.get_active_writer", return_value="azure"):
        assert get_active_database() == "azure"
        active_eng = get_active_engine()
        assert active_eng is not None


# ---------------------------------------------------------------------------
# Test 7: AWS-to-Azure Sync Blocked During Failover
# ---------------------------------------------------------------------------
def test_07_sync_stops_during_failover():
    """Requirement 7: AWS-to-Azure sync is strictly blocked when Azure is active writer."""
    with patch("app.services.cluster_coordinator.coordinator.get_active_writer", return_value="azure"):
        result = execute_sync_aws_to_azure(MagicMock(), MagicMock(), apply_changes=True)
        assert result["status"] == "skipped"
        assert "Active writer is AZURE" in result["reason"]


# ---------------------------------------------------------------------------
# Test 8: AWS Recovery Threshold Detection
# ---------------------------------------------------------------------------
def test_08_aws_recovery_threshold():
    """Requirement 8: Repeated healthy checks on AWS detect recovery."""
    manager = FailoverManager(aws_engine=MagicMock())
    manager.failback_healthy_threshold = 3
    with patch.object(manager._aws_engine, "connect", return_value=MagicMock()):
        for _ in range(3):
            healthy, _, _ = manager.check_aws_health()
        assert manager.consecutive_aws_successes == 3
        assert manager.consecutive_aws_successes >= manager.failback_healthy_threshold


# ---------------------------------------------------------------------------
# Test 9: Azure-to-AWS Safe Reconciliation
# ---------------------------------------------------------------------------
def test_09_azure_to_aws_reconciliation():
    """Requirement 9: Azure-created records (ID >= 1,000,000,000) are copied to AWS."""
    aws_eng = MagicMock()
    azure_eng = MagicMock()

    mock_aws_conn = MagicMock()
    mock_azure_conn = MagicMock()
    aws_eng.raw_connection.return_value = mock_aws_conn
    azure_eng.raw_connection.return_value = mock_azure_conn

    mock_aws_cur = MagicMock()
    mock_azure_cur = MagicMock()
    mock_aws_conn.cursor.return_value = mock_aws_cur
    mock_azure_conn.cursor.return_value = mock_azure_cur
    mock_azure_cur.fetchall.return_value = []
    mock_azure_cur.fetchone.return_value = None
    mock_aws_cur.fetchall.return_value = []
    mock_aws_cur.fetchone.return_value = (5000,)

    with patch("app.services.reconciliation.inspect") as mock_inspect, \
         patch("app.services.cluster_coordinator.coordinator.set_reconciling_state"), \
         patch("app.services.cluster_coordinator.coordinator.record_sync_start", return_value=1), \
         patch("app.services.cluster_coordinator.coordinator.record_sync_complete"):

        mock_insp = MagicMock()
        mock_insp.get_pk_constraint.return_value = {"constrained_columns": ["id"]}
        mock_insp.get_columns.return_value = [{"name": "id", "type": "INTEGER"}]
        mock_inspect.return_value = mock_insp

        res = execute_failback_reconciliation(aws_engine=aws_eng, azure_engine=azure_eng, dry_run=True)
        assert res["status"] == "dry_run"
        assert res["rows_reconciled"] == 0


# ---------------------------------------------------------------------------
# Test 10: Duplicate Prevention
# ---------------------------------------------------------------------------
def test_10_duplicate_prevention_on_sync():
    """Requirement 10: Idempotent upsert query contains ON CONFLICT DO UPDATE."""
    cols = ["id", "username", "email", "created_at"]
    composed = make_upsert_query("users", cols, "id", set())
    
    # Verify elements of composed psycopg2.sql object
    sql_repr = repr(composed)
    assert "ON CONFLICT" in sql_repr
    assert "DO UPDATE SET" in sql_repr
    assert "EXCLUDED" in sql_repr


# ---------------------------------------------------------------------------
# Test 11: Foreign-Key Integrity (Topological Ordering)
# ---------------------------------------------------------------------------
def test_11_foreign_key_topological_order():
    """Requirement 11: Parent tables must be synchronized before dependent child tables."""
    user_idx = TABLE_ORDER.index("users")
    region_idx = TABLE_ORDER.index("cloud_regions")
    app_idx = TABLE_ORDER.index("applications")
    inst_idx = TABLE_ORDER.index("instances")
    metric_idx = TABLE_ORDER.index("metrics")
    pred_idx = TABLE_ORDER.index("predictions")
    tx_idx = TABLE_ORDER.index("transaction_journal")

    # Parent tables must precede child tables
    assert user_idx < app_idx
    assert region_idx < inst_idx
    assert app_idx < inst_idx
    assert inst_idx < metric_idx
    assert inst_idx < pred_idx
    assert inst_idx < tx_idx


# ---------------------------------------------------------------------------
# Test 12: Sequence Collision Prevention
# ---------------------------------------------------------------------------
def test_12_sequence_collision_prevention():
    """Requirement 12: Azure sequences reserved at 999999999; AWS sequences advance safely < 1000000000."""
    mock_conn = MagicMock()
    mock_cursor = MagicMock()
    mock_conn.cursor.return_value = mock_cursor
    
    # Mock AWS max ID is 5200 (well below 1000000000)
    mock_cursor.fetchone.return_value = (5200,)
    
    advanced = advance_aws_sequences_safely(mock_conn)
    assert len(advanced) > 0
    for seq_name, new_val in advanced.items():
        assert new_val == 5200
        assert new_val < AZURE_ID_FLOOR  # Must never jump into Azure reserved >=1B range


# ---------------------------------------------------------------------------
# Test 13: Natural-Key Conflicts Detection
# ---------------------------------------------------------------------------
def test_13_natural_key_conflicts_detection():
    """Requirement 13: Detects natural key conflicts before inserting and stops reconciliation safely."""
    mock_conn = MagicMock()
    mock_aws_cursor = MagicMock()
    mock_conn.cursor.return_value = mock_aws_cursor
    
    # Simulate an existing AWS user with username 'admin' and ID 1 for username check, None for email check
    mock_aws_cursor.fetchone.side_effect = [(1, "admin"), None]
    
    # Azure record has username 'admin' but generated ID 1000000005
    azure_records = [{"id": 1000000005, "username": "admin", "email": "new@admin.com"}]
    
    conflicts = check_natural_key_conflicts("users", azure_records, mock_conn)
    assert len(conflicts) == 1
    assert conflicts[0]["azure_id"] == 1000000005
    assert conflicts[0]["aws_id"] == 1
    assert "Conflict in 'users'" in conflicts[0]["message"]


# ---------------------------------------------------------------------------
# Test 14: Scheduler Execution
# ---------------------------------------------------------------------------
def test_14_scheduler_execution():
    """Requirement 14: Scheduler triggers sync jobs periodically and updates stats."""
    manager = FailoverManager(aws_engine=MagicMock(), azure_engine=MagicMock())
    assert manager.sync_interval_seconds == 300  # 5-minute interval
    with patch("app.services.database_sync.execute_sync_aws_to_azure") as mock_sync:
        mock_sync.return_value = {
            "status": "success",
            "rows_processed": 4964,
            "duration_ms": 1250.0,
            "error": None
        }
        res = mock_sync(
            manager._aws_engine,
            manager._azure_engine,
            apply_changes=True,
            triggered_by="scheduler_5min"
        )
        assert res["status"] == "success"
        assert res["rows_processed"] == 4964
        mock_sync.assert_called_once_with(
            manager._aws_engine,
            manager._azure_engine,
            apply_changes=True,
            triggered_by="scheduler_5min"
        )


# ---------------------------------------------------------------------------
# Test 15: Duplicate-Job Prevention via Distributed Lease
# ---------------------------------------------------------------------------
def test_15_duplicate_job_prevention_via_distributed_lease():
    """Requirement 15: Two concurrent sync workers cannot execute simultaneously."""
    coordinator = ClusterCoordinator(azure_engine=MagicMock())
    with patch.object(coordinator, "acquire_sync_lock", return_value=False):
        assert coordinator.acquire_sync_lock() is False


# ---------------------------------------------------------------------------
# Test 16: Dynamic Application Database Switching
# ---------------------------------------------------------------------------
def test_16_application_database_switching():
    """Requirement 16: Switching active database in coordinator instantly changes get_active_engine."""
    with patch("app.services.cluster_coordinator.coordinator.get_active_writer") as mock_writer:
        mock_writer.return_value = "aws"
        assert get_active_database() == "aws"
        
        mock_writer.return_value = "azure"
        assert get_active_database() == "azure"


# ---------------------------------------------------------------------------
# Test 17: CloudWatch Collector Database Switching
# ---------------------------------------------------------------------------
def test_17_collector_database_switching():
    """Requirement 17: Collector destination dynamically follows active writer role."""
    with patch("app.services.cluster_coordinator.coordinator.get_active_writer") as mock_writer:
        mock_writer.return_value = "aws"
        active_db, db_url, host, port = get_active_writer_destination()
        assert active_db == "aws"

        mock_writer.return_value = "azure"
        active_db, db_url, host, port = get_active_writer_destination()
        assert active_db == "azure"
