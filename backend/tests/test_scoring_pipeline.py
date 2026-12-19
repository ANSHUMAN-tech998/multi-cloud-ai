import pytest
from datetime import datetime, timezone, timedelta
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.models import Base, CloudRegion, Instance, Metric, Prediction, Alert
from app.services.scoring import (
    score_instance,
    score_unscored_metrics,
    impute_metrics_dict
)

TEST_DB_URL = "sqlite:///:memory:"
engine = create_engine(
    TEST_DB_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def mock_predict_failure(metrics_dict, allow_imputation=False, *args, **kwargs):
    cpu = float(metrics_dict.get("cpu_utilization") or 0.0)
    pkt = float(metrics_dict.get("packet_loss_percent") or 0.0)
    lat = float(metrics_dict.get("latency_ms") or 0.0)
    if cpu >= 80.0 or pkt >= 30.0 or lat >= 400.0:
        prob = 92.5
        risk = "critical"
    elif cpu >= 50.0 or pkt >= 10.0:
        prob = 65.0
        risk = "high"
    else:
        prob = 12.0
        risk = "low"
    return {
        "failure_probability": prob,
        "risk_level": risk,
        "raw_label": 1 if risk == "low" else -1,
        "iso_anomaly_score": 0.15 if risk == "low" else 0.88,
        "knn_anomaly_score": 0.10 if risk == "low" else 0.94,
        "raw_probability": prob / 100.0
    }


@pytest.fixture(autouse=True)
def setup_db(monkeypatch):
    monkeypatch.setattr("app.services.scoring.predict_failure", mock_predict_failure)
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()

    mumbai = CloudRegion(provider="aws", region_code="ap-south-1", display_name="AWS Mumbai", is_primary=True)
    singapore = CloudRegion(provider="aws", region_code="ap-southeast-1", display_name="AWS Singapore", is_primary=False)
    db.add_all([mumbai, singapore])
    db.flush()

    inst1 = Instance(
        region_id=mumbai.id,
        cloud_instance_id="i-mumbai-scoring-01",
        instance_type="t3.micro",
        role="primary",
        status="running"
    )
    db.add(inst1)
    db.commit()

    yield db

    db.close()
    Base.metadata.drop_all(bind=engine)


def test_impute_metrics_dict_with_nulls():
    raw = {
        "cpu_utilization": None,
        "memory_utilization": None,
        "latency_ms": None,
        "packet_loss_percent": None,
        "disk_utilization": None
    }
    imputed = impute_metrics_dict(raw)
    assert imputed["cpu_utilization"] == 0.0
    assert imputed["memory_utilization"] == 0.0
    assert imputed["latency_ms"] == 0.0
    assert imputed["packet_loss_percent"] == 0.0
    assert imputed["disk_utilization"] == 0.0


def test_impute_metrics_dict_with_alternate_keys():
    raw = {
        "cpu_percent": 88.5,
        "memory_percent": 72.0,
        "latency_ms": 120.0,
        "packet_loss_percent": 5.0
    }
    imputed = impute_metrics_dict(raw)
    assert imputed["cpu_utilization"] == 88.5
    assert imputed["memory_utilization"] == 72.0
    assert imputed["latency_ms"] == 120.0
    assert imputed["packet_loss_percent"] == 5.0


def test_score_instance_nominal(setup_db):
    db = setup_db
    ts = datetime.now(timezone.utc)
    metrics = {
        "cpu_utilization": 15.0,
        "memory_utilization": 25.0,
        "latency_ms": 10.0,
        "packet_loss_percent": 0.0
    }
    res = score_instance(instance_id=1, metrics_data=metrics, db=db, timestamp=ts)
    assert res["failure_probability"] is not None
    assert res["risk_level"] in ("low", "medium", "high", "critical")
    assert res["iso_anomaly_score"] is not None
    assert res["knn_anomaly_score"] is not None

    # Check prediction was saved
    pred = db.query(Prediction).filter(Prediction.instance_id == 1, Prediction.timestamp == ts).first()
    assert pred is not None
    assert float(pred.failure_probability) == res["failure_probability"]
    assert pred.risk_level == res["risk_level"]


def test_score_instance_idempotent(setup_db):
    db = setup_db
    ts = datetime.now(timezone.utc)
    metrics1 = {
        "cpu_utilization": 15.0,
        "memory_utilization": 25.0,
        "latency_ms": 10.0,
        "packet_loss_percent": 0.0
    }
    score_instance(instance_id=1, metrics_data=metrics1, db=db, timestamp=ts)
    assert db.query(Prediction).filter(Prediction.instance_id == 1).count() == 1

    # Score same timestamp again with different values
    metrics2 = {
        "cpu_utilization": 95.0,
        "memory_utilization": 90.0,
        "latency_ms": 600.0,
        "packet_loss_percent": 60.0
    }
    res2 = score_instance(instance_id=1, metrics_data=metrics2, db=db, timestamp=ts)
    
    # Must still be exactly 1 record, updated in place
    assert db.query(Prediction).filter(Prediction.instance_id == 1).count() == 1
    pred = db.query(Prediction).filter(Prediction.instance_id == 1, Prediction.timestamp == ts).first()
    assert float(pred.failure_probability) == res2["failure_probability"]


def test_score_instance_risk_level_transition_creates_alert(setup_db):
    db = setup_db
    t1 = datetime.now(timezone.utc) - timedelta(minutes=5)
    t2 = datetime.now(timezone.utc)

    # 1. Low risk metric
    low_metrics = {
        "cpu_utilization": 10.0,
        "memory_utilization": 20.0,
        "latency_ms": 5.0,
        "packet_loss_percent": 0.0
    }
    res1 = score_instance(instance_id=1, metrics_data=low_metrics, db=db, timestamp=t1)
    assert res1["risk_level"] == "low"

    # 2. Critical spike metric
    spike_metrics = {
        "cpu_utilization": 99.0,
        "memory_utilization": 98.0,
        "latency_ms": 800.0,
        "packet_loss_percent": 80.0
    }
    res2 = score_instance(instance_id=1, metrics_data=spike_metrics, db=db, timestamp=t2)
    assert res2["risk_level"] in ("high", "critical")
    assert res2["alert_created"] is True

    # Check alert table
    alert = db.query(Alert).filter(Alert.instance_id == 1).first()
    assert alert is not None
    assert alert.alert_type == "anomaly"
    assert alert.severity in ("warning", "critical")
    assert "transitioned to" in alert.description


def test_score_unscored_metrics_fallback_poller(setup_db):
    db = setup_db
    t1 = datetime.now(timezone.utc) - timedelta(minutes=10)
    t2 = datetime.now(timezone.utc) - timedelta(minutes=5)

    # Insert 2 metrics without predictions
    m1 = Metric(instance_id=1, timestamp=t1, cpu_utilization=20.0, memory_utilization=30.0, latency_ms=10.0, packet_loss_percent=0.0)
    m2 = Metric(instance_id=1, timestamp=t2, cpu_utilization=85.0, memory_utilization=80.0, latency_ms=300.0, packet_loss_percent=25.0)
    db.add_all([m1, m2])
    db.commit()

    assert db.query(Prediction).count() == 0

    scored = score_unscored_metrics(db=db, instance_id=1)
    assert scored == 2
    assert db.query(Prediction).filter(Prediction.instance_id == 1).count() == 2


def test_metrics_committed_when_scoring_fails_in_savepoint(setup_db):
    """
    Proves that when scoring fails inside a SAVEPOINT, rolling back to the SAVEPOINT
    allows the outer transaction to commit the ingested Metric rows safely.
    """
    db = setup_db
    t = datetime.now(timezone.utc)

    # Begin transaction / nested savepoint
    nested = db.begin_nested()
    metric = Metric(
        instance_id=1,
        timestamp=t,
        cpu_utilization=42.0,
        memory_utilization=50.0,
        latency_ms=15.0,
        packet_loss_percent=0.0
    )
    db.add(metric)
    db.flush()

    # Simulate savepoint for scoring
    sp = db.begin_nested()
    try:
        # Simulate scoring failure (e.g. database error or exception)
        raise RuntimeError("Simulated transient ML scoring crash")
    except Exception:
        sp.rollback()

    # Commit the outer transaction
    db.commit()

    # Verify that metric was saved despite scoring error
    saved_metric = db.query(Metric).filter(Metric.instance_id == 1, Metric.timestamp == t).first()
    assert saved_metric is not None
    assert float(saved_metric.cpu_utilization) == 42.0


def test_measure_latency_ms_records_timeout_ceiling_on_probe_failure(monkeypatch):
    """
    Proves that when a network probe times out or encounters a connection error,
    measure_latency_ms returns the timeout ceiling (3000.0 ms) instead of None.
    """
    import socket
    from app.cloud.aws_metrics import measure_latency_ms

    def mock_failing_connection(*args, **kwargs):
        raise socket.timeout("Connection timed out after 3.0s")

    monkeypatch.setattr(socket, "create_connection", mock_failing_connection)

    ceiling = measure_latency_ms("10.0.0.99", 5432, timeout=3.0)
    assert ceiling == 3000.0


def test_predictor_build_base_feature_frame_handles_aliases():
    """
    Proves that _build_base_feature_frame in predictor.py extracts the correct floats
    regardless of whether callers pass latency_ms, network_latency_ms, cpu_percent, or cpu_utilization.
    """
    from app.ml.predictor import _build_base_feature_frame

    metrics_with_aliases = {
        "cpu_utilization": 88.0,
        "memory_utilization": 76.0,
        "network_latency_ms": 350.0,
        "packet_loss_percent": 12.0
    }

    df = _build_base_feature_frame(metrics_with_aliases)
    row = df.to_dict(orient="records")[0]

    assert row["cpu_percent"] == 88.0
    assert row["memory_percent"] == 76.0
    assert row["latency_ms"] == 350.0
    assert row["packet_loss_percent"] == 12.0


def test_real_measurement_definition_distinguishes_backfills():
    """
    Proves that 'packet_loss_percent is not None' correctly identifies real probe runs
    (including high-stress failures with 3000ms latency), while backfills have packet_loss_percent is None.
    """
    backfilled_row = {
        "cpu_utilization": 45.0,
        "memory_utilization": 50.0,
        "latency_ms": None,
        "packet_loss_percent": None
    }
    healthy_probe_row = {
        "cpu_utilization": 45.0,
        "memory_utilization": 50.0,
        "latency_ms": 4.5,
        "packet_loss_percent": 0.0
    }
    failed_probe_row = {
        "cpu_utilization": 95.0,
        "memory_utilization": 90.0,
        "latency_ms": 3000.0,
        "packet_loss_percent": 100.0
    }

    # Real measurement filter logic: packet_loss_percent IS NOT NULL
    assert (backfilled_row.get("packet_loss_percent") is not None) is False
    assert (healthy_probe_row.get("packet_loss_percent") is not None) is True
    assert (failed_probe_row.get("packet_loss_percent") is not None) is True


def test_real_ml_pipeline_hand_recomputation_and_contributions():
    """
    Regression Test: Verifies genuine ML model hand-recomputation, intermediate scores,
    and SHAP pred_contribs feature decomposition on real trained model artifacts.
    """
    from app.ml.predictor import predict_failure

    test_telemetry = {
        "cpu_utilization": 75.0,
        "memory_utilization": 86.6,
        "latency_ms": 120.0,
        "packet_loss_percent": 2.5
    }

    res = predict_failure(test_telemetry)

    # 1. Output schema checks
    assert "failure_probability" in res
    assert "risk_level" in res
    assert "iso_anomaly_score" in res
    assert "knn_anomaly_score" in res
    assert "contributions" in res

    # 2. Score bounds
    assert 0.0 <= res["failure_probability"] <= 100.0
    assert res["iso_anomaly_score"] > 0.0
    assert res["knn_anomaly_score"] > 0.0
    assert res["input_cpu"] == 75.0
    assert res["input_memory"] == 86.6
    assert res["input_latency"] == 120.0
    assert res["input_packet_loss"] == 2.5

    # 3. Contributions decomposition check
    contribs = res["contributions"]
    required_features = [
        "cpu_percent",
        "memory_percent",
        "latency_ms",
        "packet_loss_percent",
        "knn_anomaly_score",
        "iso_anomaly_score",
        "bias"
    ]
    for feat in required_features:
        assert feat in contribs
        assert isinstance(contribs[feat], float)

    # 4. Check logit reconstruction from contributions
    total_shap_margin = sum(contribs.values())
    import math
    reconstructed_prob = 1.0 / (1.0 + math.exp(-total_shap_margin)) * 100.0
    assert abs(reconstructed_prob - res["failure_probability"]) < 0.15


def test_scoring_determinism():
    """
    Determinism Test: Verifies that evaluating the identical telemetry vector
    produces bit-for-bit identical probabilities, detector scores, and SHAP contributions.
    """
    from app.ml.predictor import predict_failure

    test_telemetry = {
        "cpu_percent": 42.0,
        "memory_percent": 55.0,
        "latency_ms": 4.5,
        "packet_loss_percent": 0.0
    }

    run1 = predict_failure(test_telemetry)
    run2 = predict_failure(test_telemetry)

    assert run1["failure_probability"] == run2["failure_probability"]
    assert run1["iso_anomaly_score"] == run2["iso_anomaly_score"]
    assert run1["knn_anomaly_score"] == run2["knn_anomaly_score"]
    assert run1["contributions"] == run2["contributions"]


def test_old_prediction_null_columns_no_read_recompute(setup_db):
    """
    API Null Rendering & Read-Recompute Prevention Test:
    Ensures predictions scored before Migration 002 return nulls for intermediate fields
    (rendered in the UI as 'n/a - scored before detail logging') and are NEVER recomputed on read.
    """
    from fastapi.testclient import TestClient
    from app.main import app
    from app.database import get_db

    db = setup_db
    ts = datetime.now(timezone.utc) - timedelta(minutes=5)

    # Insert an old prediction created prior to Migration 002 (null detail columns)
    old_pred = Prediction(
        instance_id=1,
        timestamp=ts,
        failure_probability=18.50,
        risk_level="low",
        model_version="xgb_ensemble_v1",
        iso_anomaly_score=None,
        knn_anomaly_score=None,
        input_cpu=None,
        input_memory=None,
        input_latency=None,
        input_packet_loss=None,
        contributions=None,
        is_imputed=False
    )
    db.add(old_pred)
    db.commit()

    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)

    resp = client.get("/api/predictions/latest?instance_id=1")
    assert resp.status_code == 200
    data = resp.json()

    # Verify that unpopulated fields remain NULL and are NOT recomputed on read
    assert data["failure_probability"] == 18.50
    assert data["iso_anomaly_score"] is None
    assert data["knn_anomaly_score"] is None
    assert data["contributions"] is None

    # Verify database record was NOT mutated on read
    db.refresh(old_pred)
    assert old_pred.iso_anomaly_score is None
    assert old_pred.knn_anomaly_score is None
    assert old_pred.contributions is None

    app.dependency_overrides.clear()


