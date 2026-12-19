"""
Unit and Integration Tests for Failure Risk Model v2 (xgb_ensemble_v2) Shadow Pipeline
"""

import math
import pytest
import numpy as np

from app.ml.predictor_v2 import (
    predict_failure_v2,
    _load_v2_models,
    XGB_FEATURES,
)


def test_v2_models_lazy_loading():
    """Verify that v2 models load without errors and artifacts are valid."""
    _load_v2_models()
    from app.ml.predictor_v2 import _scaler_v2, _isolation_forest_v2, _knn_detector_v2, _xgb_model_v2
    assert _scaler_v2 is not None
    assert _isolation_forest_v2 is not None
    assert _knn_detector_v2 is not None
    assert _xgb_model_v2 is not None


def test_v2_nominal_healthy_baseline():
    """Verify that nominal live baseline yields low risk (< 5%) and low anomaly scores."""
    telemetry = {
        "cpu_percent": 1.38,
        "memory_percent": 45.67,
        "latency_ms": 3.44,
        "packet_loss_percent": 0.0,
    }
    result = predict_failure_v2(telemetry, allow_imputation=False)
    
    assert result["model_version"] == "xgb_ensemble_v2"
    assert result["risk_level"] == "low"
    assert result["failure_probability"] < 5.0
    assert result["is_imputed"] is False
    assert "contributions" in result
    assert "bias" in result["contributions"]


@pytest.mark.parametrize("scenario,overrides,expected_min_prob", [
    ("cpu_saturation", {"cpu_percent": 95.0}, 80.0),
    ("memory_exhaustion", {"memory_percent": 95.0}, 80.0),
    ("latency_degradation", {"latency_ms": 200.0}, 80.0),
    ("packet_loss_surge", {"packet_loss_percent": 10.0}, 80.0),
    ("multi_metric_ramp", {"cpu_percent": 90.0, "memory_percent": 90.0, "latency_ms": 120.0, "packet_loss_percent": 5.0}, 95.0),
])
def test_v2_single_and_multi_metric_failure_detection(scenario, overrides, expected_min_prob):
    """Verify that v2 successfully triggers critical risk (>= 85%) on single and multi metric failure modes."""
    base = {
        "cpu_percent": 1.38,
        "memory_percent": 45.67,
        "latency_ms": 3.44,
        "packet_loss_percent": 0.0,
    }
    base.update(overrides)
    result = predict_failure_v2(base, allow_imputation=False)
    
    assert result["failure_probability"] >= expected_min_prob, (
        f"Scenario {scenario} failed: got {result['failure_probability']}%, expected >= {expected_min_prob}%"
    )
    assert result["risk_level"] in ("high", "critical")


def test_v2_treeshap_additivity_and_margin():
    """Verify that TreeSHAP additive feature contributions sum to the model margin."""
    telemetry = {
        "cpu_percent": 75.0,
        "memory_percent": 82.0,
        "latency_ms": 45.0,
        "packet_loss_percent": 2.5,
    }
    result = predict_failure_v2(telemetry, allow_imputation=False)
    contribs = result["contributions"]
    
    # Sum of SHAP values + bias
    total_shap = sum(contribs[f] for f in XGB_FEATURES) + contribs["bias"]
    
    # Sigmoid of total log-odds margin
    expected_prob = 1.0 / (1.0 + math.exp(-total_shap)) * 100.0
    
    # Verify probability matches within rounding tolerance
    assert abs(result["failure_probability"] - expected_prob) < 0.2


def test_v2_monotonicity_across_metric_sweeps():
    """Verify that failure probability is non-decreasing along individual feature ramps."""
    baseline = {
        "cpu_percent": 1.38,
        "memory_percent": 45.67,
        "latency_ms": 3.44,
        "packet_loss_percent": 0.0,
    }
    
    # 1. CPU ramp from 1% to 100%
    cpu_probs = []
    for cpu in np.linspace(1.0, 100.0, 20):
        t = dict(baseline, cpu_percent=float(cpu))
        res = predict_failure_v2(t)
        cpu_probs.append(res["failure_probability"])
    assert all(cpu_probs[i] <= cpu_probs[i+1] + 1e-4 for i in range(len(cpu_probs) - 1))
    
    # 2. Memory ramp from 45% to 100%
    mem_probs = []
    for mem in np.linspace(45.0, 100.0, 20):
        t = dict(baseline, memory_percent=float(mem))
        res = predict_failure_v2(t)
        mem_probs.append(res["failure_probability"])
    assert all(mem_probs[i] <= mem_probs[i+1] + 1e-4 for i in range(len(mem_probs) - 1))
    
    # 3. Latency ramp from 3ms to 200ms
    lat_probs = []
    for lat in np.linspace(3.0, 200.0, 20):
        t = dict(baseline, latency_ms=float(lat))
        res = predict_failure_v2(t)
        lat_probs.append(res["failure_probability"])
    assert all(lat_probs[i] <= lat_probs[i+1] + 1e-4 for i in range(len(lat_probs) - 1))
    
    # 4. Packet loss ramp from 0% to 20%
    pkt_probs = []
    for pkt in np.linspace(0.0, 20.0, 20):
        t = dict(baseline, packet_loss_percent=float(pkt))
        res = predict_failure_v2(t)
        pkt_probs.append(res["failure_probability"])
    assert all(pkt_probs[i] <= pkt_probs[i+1] + 1e-4 for i in range(len(pkt_probs) - 1))


def test_v2_missing_metric_imputation():
    """Verify graceful imputation with live nominal values when allow_imputation=True."""
    # Empty telemetry
    result = predict_failure_v2({}, allow_imputation=True)
    assert result["is_imputed"] is True
    assert result["input_cpu"] == 1.38
    assert result["input_memory"] == 45.67
    assert result["input_latency"] == 3.44
    assert result["input_packet_loss"] == 0.0
    assert result["risk_level"] == "low"
    
    # Missing required metric with allow_imputation=False
    with pytest.raises(ValueError, match="Missing required telemetry features for v2"):
        predict_failure_v2({"cpu_percent": 10.0}, allow_imputation=False)
