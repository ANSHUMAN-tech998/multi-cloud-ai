"""
Shadow-Mode Predictor Engine: Failure Risk Model v2 (xgb_ensemble_v2)
=====================================================================
Evaluates incoming telemetry using the retrained v2 ensemble:
1. RobustScaler normalizes raw 4 telemetry features against live empirical baseline.
2. Clean Isolation Forest and PyOD KNN anomaly detectors compute intermediate scores.
3. Monotonic XGBoost Classifier predicts failure risk with guaranteed non-decreasing risk curves.
4. TreeSHAP provides exact feature attributions across all 6 features.
"""

import os
from typing import Dict, Any, Optional

try:
    import joblib
except ImportError:
    joblib = None

try:
    import pandas as pd
except ImportError:
    pd = None

try:
    import xgboost as xgb
except ImportError:
    xgb = None

import numpy as np

ML_DIR = os.path.dirname(os.path.abspath(__file__))
SCALER_V2_PATH = os.path.join(ML_DIR, "robust_scaler_v2.pkl")
ISOLATION_FOREST_V2_PATH = os.path.join(ML_DIR, "isolation_forest_v2.pkl")
KNN_DETECTOR_V2_PATH = os.path.join(ML_DIR, "knn_detector_v2.pkl")
XGBOOST_MODEL_V2_PATH = os.path.join(ML_DIR, "xgboost_model_v2.json")

BASE_FEATURES = [
    "cpu_percent",
    "memory_percent",
    "latency_ms",
    "packet_loss_percent",
]

XGB_FEATURES = [
    "cpu_percent",
    "memory_percent",
    "latency_ms",
    "packet_loss_percent",
    "knn_anomaly_score",
    "iso_anomaly_score",
]

FEATURE_ALIASES = {
    "cpu_percent": ["cpu_percent", "cpu_utilization", "cpu"],
    "memory_percent": ["memory_percent", "memory_utilization", "memory", "mem"],
    "latency_ms": ["latency_ms", "network_latency_ms", "latency", "ping_ms"],
    "packet_loss_percent": ["packet_loss_percent", "packet_loss", "loss_percent", "loss"],
}

_scaler_v2 = None
_isolation_forest_v2 = None
_knn_detector_v2 = None
_xgb_model_v2 = None


def _load_v2_models():
    """Lazily loads and caches the v2 model artifacts."""
    global _scaler_v2, _isolation_forest_v2, _knn_detector_v2, _xgb_model_v2
    if joblib is None or xgb is None or pd is None:
        raise RuntimeError("ML libraries (joblib, pandas, xgboost) are required for ML predictions.")
    if _scaler_v2 is None:
        _scaler_v2 = joblib.load(SCALER_V2_PATH)
    if _isolation_forest_v2 is None:
        _isolation_forest_v2 = joblib.load(ISOLATION_FOREST_V2_PATH)
    if _knn_detector_v2 is None:
        _knn_detector_v2 = joblib.load(KNN_DETECTOR_V2_PATH)
    if _xgb_model_v2 is None:
        _xgb_model_v2 = xgb.XGBClassifier()
        _xgb_model_v2.load_model(XGBOOST_MODEL_V2_PATH)


def predict_failure_v2(telemetry: Dict[str, Any], allow_imputation: bool = True) -> Dict[str, Any]:
    """
    Evaluates telemetry using Model v2 (xgb_ensemble_v2) in shadow mode.
    """
    _load_v2_models()

    features = {}
    missing = []
    is_imputed = False

    for canonical, aliases in FEATURE_ALIASES.items():
        val = None
        for alias in aliases:
            if alias in telemetry and telemetry[alias] is not None:
                try:
                    val = float(telemetry[alias])
                    break
                except (ValueError, TypeError):
                    pass
        if val is not None:
            features[canonical] = val
        else:
            missing.append(canonical)

    if missing:
        if not allow_imputation:
            raise ValueError(f"Missing required telemetry features for v2: {missing}")
        # Default nominal live values
        defaults = {
            "cpu_percent": 1.38,
            "memory_percent": 45.67,
            "latency_ms": 3.44,
            "packet_loss_percent": 0.0,
        }
        for m in missing:
            features[m] = defaults[m]
        is_imputed = True

    raw_vector = np.array([[
        features["cpu_percent"],
        features["memory_percent"],
        features["latency_ms"],
        features["packet_loss_percent"],
    ]], dtype=np.float32)

    # 1. Scale with RobustScaler
    scaled_vector = _scaler_v2.transform(raw_vector)

    # 2. Compute Anomaly Detector Scores
    iso_score = float(-_isolation_forest_v2.score_samples(scaled_vector)[0])
    knn_score = float(_knn_detector_v2.decision_function(scaled_vector)[0])

    # 3. XGBoost 6-Feature Vector
    xgb_input = np.array([[
        features["cpu_percent"],
        features["memory_percent"],
        features["latency_ms"],
        features["packet_loss_percent"],
        knn_score,
        iso_score,
    ]], dtype=np.float32)

    # 4. Predict Failure Probability
    prob = float(_xgb_model_v2.predict_proba(xgb_input)[0, 1]) * 100.0

    # Risk level classification
    if prob >= 80.0:
        risk_level = "critical"
    elif prob >= 60.0:
        risk_level = "high"
    elif prob >= 30.0:
        risk_level = "medium"
    else:
        risk_level = "low"

    # 5. Exact TreeSHAP Explainability Contributions
    booster = _xgb_model_v2.get_booster()
    dmatrix = xgb.DMatrix(xgb_input, feature_names=XGB_FEATURES)
    shap_vals = booster.predict(dmatrix, pred_contribs=True)[0]

    contributions = {
        feat: round(float(shap_vals[idx]), 4)
        for idx, feat in enumerate(XGB_FEATURES)
    }
    contributions["bias"] = round(float(shap_vals[-1]), 4)

    return {
        "failure_probability": round(prob, 2),
        "risk_level": risk_level,
        "model_version": "xgb_ensemble_v2",
        "iso_anomaly_score": round(iso_score, 4),
        "knn_anomaly_score": round(knn_score, 4),
        "input_cpu": round(features["cpu_percent"], 2),
        "input_memory": round(features["memory_percent"], 2),
        "input_latency": round(features["latency_ms"], 2),
        "input_packet_loss": round(features["packet_loss_percent"], 2),
        "contributions": contributions,
        "is_imputed": is_imputed,
    }
