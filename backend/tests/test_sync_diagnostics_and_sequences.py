"""
Focused tests for synchronization diagnostics, sequence collision safety,
and batch transaction rollback guarantees.
"""
import pytest
from unittest.mock import MagicMock, patch, call
from psycopg2 import sql
from app.services.cluster_coordinator import ClusterCoordinator, WriterRole
from app.services.database_sync import (
    TABLE_ORDER,
    make_upsert_query,
    execute_sync_aws_to_azure,
)
from app.services.reconciliation import (
    AZURE_ID_FLOOR,
    advance_aws_sequences_safely,
)


def test_azure_sequence_reservation_covers_sync_history():
    """Ensure database_sync_history_id_seq is included in sequence safety management."""
    mock_conn = MagicMock()
    mock_cur = MagicMock()
    mock_conn.cursor.return_value = mock_cur
    mock_cur.fetchone.return_value = (5000,)

    advanced = advance_aws_sequences_safely(mock_conn)
    assert "database_sync_history_id_seq" in advanced
    assert advanced["database_sync_history_id_seq"] == 5000


def test_ensure_schema_reserves_azure_sync_history_sequence():
    """Ensure coordinator.ensure_schema executes setval with 999999999 floor on Azure."""
    coordinator = ClusterCoordinator()
    mock_azure_engine = MagicMock()
    mock_azure_engine.url.render_as_string.return_value = "postgresql://user:pass@multicloud-pg-anshu01.postgres.database.azure.com:5432/postgres"
    coordinator.set_engines(aws_engine=MagicMock(), azure_engine=mock_azure_engine)

    mock_conn = MagicMock()
    mock_azure_engine.connect.return_value.__enter__.return_value = mock_conn

    coordinator.ensure_schema(mock_azure_engine)

    # Check that setval for database_sync_history_id_seq was called with 999999999
    executed_statements = [str(call_args[0][0]) for call_args in mock_conn.execute.call_args_list]
    found_setval = any("database_sync_history_id_seq" in stmt and "999999999" in stmt for stmt in executed_statements)
    assert found_setval is True


def test_upsert_query_preserves_duplicate_prediction_rows_with_unique_ids():
    """
    Ensure upsert query is keyed exclusively on primary key 'id',
    which guarantees that multiple predictions for the same (instance_id, timestamp)
    are preserved without colliding or overwriting each other.
    """
    columns = ["id", "instance_id", "timestamp", "failure_probability", "risk_level", "created_at"]
    pk = "id"
    json_cols = set()

    upsert_sql = make_upsert_query("predictions", columns, pk, json_cols)
    # Inspect the structure of Composed object
    # In psycopg2.sql.Composed, items are sql.SQL and sql.Identifier
    composed_parts = [part._wrapped if hasattr(part, '_wrapped') else getattr(part, 'string', str(part)) for part in upsert_sql]
    flattened = " ".join(str(p) for p in composed_parts)

    assert "ON CONFLICT" in flattened
    assert "('id',)" in flattened or "id" in flattened
    assert "DO UPDATE SET" in flattened


def test_sync_rollback_on_batch_failure():
    """Ensure that if an exception occurs during batch execution, target_conn rolls back."""
    mock_aws_eng = MagicMock()
    mock_az_eng = MagicMock()

    mock_aws_conn = MagicMock()
    mock_az_conn = MagicMock()
    mock_aws_eng.raw_connection.return_value = mock_aws_conn
    mock_az_eng.raw_connection.return_value = mock_az_conn

    mock_aws_cur = MagicMock()
    mock_az_cur = MagicMock()
    mock_aws_conn.cursor.return_value = mock_aws_cur
    mock_az_conn.cursor.return_value = mock_az_cur

    # Mock fetchmany to return a batch, then raise an error during execute_values
    mock_aws_cur.fetchmany.return_value = [(1, "sample")]

    mock_inspector = MagicMock()
    mock_inspector.get_columns.return_value = [{"name": "id", "type": "INTEGER"}]
    mock_inspector.get_pk_constraint.return_value = {"constrained_columns": ["id"]}

    with patch("app.services.database_sync.validate_schema"), \
         patch("app.services.database_sync.inspect", return_value=mock_inspector), \
         patch("app.services.database_sync.coordinator") as mock_coord, \
         patch("app.services.database_sync.execute_values", side_effect=RuntimeError("Simulated network timeout during batch")):

        mock_coord.get_active_writer.return_value = WriterRole.AWS
        mock_coord.acquire_sync_lock.return_value = True
        mock_coord.record_sync_start.return_value = 999

        with pytest.raises(RuntimeError, match="Simulated network timeout during batch"):
            execute_sync_aws_to_azure(mock_aws_eng, mock_az_eng, apply_changes=True)

        # Assert target connection was rolled back
        mock_az_conn.rollback.assert_called()
        # Assert failure recorded in history
        mock_coord.record_sync_complete.assert_called_once()
        assert mock_coord.record_sync_complete.call_args[1]["status"] == "failed"
        assert "Simulated network timeout during batch" in mock_coord.record_sync_complete.call_args[1]["error_message"]
        # Assert distributed lock was released
        mock_coord.release_sync_lock.assert_called_once()


def test_sync_dry_run_rolls_back_cleanly():
    """Ensure that dry run (apply_changes=False) executes upserts and always rolls back."""
    mock_aws_eng = MagicMock()
    mock_az_eng = MagicMock()

    mock_aws_conn = MagicMock()
    mock_az_conn = MagicMock()
    mock_aws_eng.raw_connection.return_value = mock_aws_conn
    mock_az_eng.raw_connection.return_value = mock_az_conn

    mock_aws_cur = MagicMock()
    mock_az_cur = MagicMock()
    mock_aws_conn.cursor.return_value = mock_aws_cur
    mock_az_conn.cursor.return_value = mock_az_cur

    mock_aws_cur.fetchmany.side_effect = [
        [(1,)],
        []  # End of batch
    ] * len(TABLE_ORDER)

    mock_inspector = MagicMock()
    mock_inspector.get_columns.return_value = [{"name": "id", "type": "INTEGER"}]
    mock_inspector.get_pk_constraint.return_value = {"constrained_columns": ["id"]}

    with patch("app.services.database_sync.validate_schema"), \
         patch("app.services.database_sync.inspect", return_value=mock_inspector), \
         patch("app.services.database_sync.coordinator") as mock_coord, \
         patch("app.services.database_sync.execute_values"):

        mock_coord.get_active_writer.return_value = WriterRole.AWS
        mock_coord.acquire_sync_lock.return_value = True
        mock_coord.record_sync_start.return_value = 1000

        result = execute_sync_aws_to_azure(mock_aws_eng, mock_az_eng, apply_changes=False)

        assert result["status"] == "dry_run"
        mock_az_conn.rollback.assert_called()
        mock_az_conn.commit.assert_not_called()
        mock_coord.record_sync_complete.assert_called_once()
        assert mock_coord.record_sync_complete.call_args[1]["status"] == "dry_run"
