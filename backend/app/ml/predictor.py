"""
Failure Prediction and Security Detection ML Pipeline.

Architecture:
    LATEST METRICS (cpu_percent, memory_percent, latency_ms, packet_loss_percent)
          │
          ├──> Isolation Forest ──> iso_anomaly_score
          │
          └──> KNN Detector     ──> knn_anomaly_score
          │
          ▼
    XGBoost Classifier (6 features: 4 telemetry + 2 anomaly scores)
          │
          ▼
    XGBoost failure-risk probability (model-estimated failure probability)
          │
          ▼
    Risk Level (low / medium / high / critical)

Note: Disk utilization is NOT passed into this pipeline because the saved trained
models (isolation_forest.pkl, knn_detector.pkl, xgboost_model.json) were trained
specifically on 4 telemetry features + 2 anomaly scores.
"""

import os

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

ML_DIR = os.path.dirname(os.path.abspath(__file__))
ISOLATION_FOREST_PATH = os.path.join(ML_DIR, "isolation_forest.pkl")
KNN_DETECTOR_PATH = os.path.join(ML_DIR, "knn_detector.pkl")
XGBOOST_MODEL_PATH = os.path.join(ML_DIR, "xgboost_model.json")


# Verified base features expected by IsolationForest and KNN detector (4 features)
BASE_FEATURES = [
    "cpu_percent",
    "memory_percent",
    "latency_ms",
    "packet_loss_percent",
]

# Verified features expected by XGBClassifier in exact order (6 features)
XGB_FEATURES = [
    "cpu_percent",
    "memory_percent",
    "latency_ms",
    "packet_loss_percent",
    "knn_anomaly_score",
    "iso_anomaly_score",
]

# Maps base features to all known aliases across database schemas, APIs, and tests
FEATURE_ALIASES = {
    "cpu_percent": ["cpu_percent", "cpu_utilization", "cpu"],
    "memory_percent": ["memory_percent", "memory_utilization", "memory", "mem"],
    "latency_ms": ["latency_ms", "network_latency_ms", "latency", "ping_ms"],
    "packet_loss_percent": ["packet_loss_percent", "packet_loss", "loss_percent", "loss"],
}

# Maps standard model feature names to database column names for reference
DB_TO_MODEL_FEATURE_MAP = {
    "cpu_percent": "cpu_utilization",
    "memory_percent": "memory_utilization",
    "latency_ms": "latency_ms",
    "packet_loss_percent": "packet_loss_percent",
}

_isolation_forest = None
_knn_detector = None
_xgb_model = None


def _load_models():
    """Lazily loads and caches the 3 model artifacts."""
    global _isolation_forest, _knn_detector, _xgb_model
    if joblib is None or xgb is None or pd is None:
        raise RuntimeError("ML libraries (joblib, pandas, xgboost) are required for ML predictions.")
    if _isolation_forest is None:
        _isolation_forest = joblib.load(ISOLATION_FOREST_PATH)
    if _knn_detector is None:
        _knn_detector = joblib.load(KNN_DETECTOR_PATH)
    if _xgb_model is None:
        _xgb_model = xgb.XGBClassifier()
        _xgb_model.load_model(XGBOOST_MODEL_PATH)



def _build_base_feature_frame(metrics: dict, allow_imputation: bool = False) -> pd.DataFrame:
    """
    Constructs a 1-row DataFrame containing the 4 base telemetry features.
    Accepts database column names, API schemas, or common aliases.
    If allow_imputation is False, raises ValueError if any required feature is missing.
    """
    row = {}
    missing = []
    for feature_name in BASE_FEATURES:
        aliases = FEATURE_ALIASES.get(feature_name, [feature_name])
        val = None
        for alias in aliases:
            if alias in metrics and metrics[alias] is not None:
                val = metrics[alias]
                break
        if val is None:
            if not allow_imputation:
                missing.append(feature_name)
            else:
                val = 0.0
        row[feature_name] = float(val) if val is not None else 0.0

    if missing:
        raise ValueError(f"Missing required telemetry metric(s): {', '.join(missing)}. Scoring skipped.")

    return pd.DataFrame([row], columns=BASE_FEATURES)


def get_risk_level(failure_probability: float) -> str:
    """
    Maps failure probability (0-100) to a consistent risk tier:
      - 0.00  - 24.99: low
      - 25.00 - 49.99: medium
      - 50.00 - 79.99: high
      - 80.00 - 100.0: critical
    """
    if failure_probability >= 80.0:
        return "critical"
    elif failure_probability >= 50.0:
        return "high"
    elif failure_probability >= 25.0:
        return "medium"
    return "low"


def predict_failure(metrics: dict, allow_imputation: bool = False) -> dict:
    """
    Executes the multi-stage Failure Prediction pipeline:
      1. Builds 4 base telemetry features from metrics dict (validates presence).
      2. Computes Isolation Forest anomaly score (-score_samples).
      3. Computes KNN detector anomaly score (decision_function).
      4. Assembles 6-feature input vector for XGBoost.
      5. Runs XGBoost predict_proba to obtain class-1 failure probability.
      6. Maps to standardized risk level.

    Returns:
        {
            "failure_probability": float (0.0 to 100.0),
            "risk_level": str ("low", "medium", "high", "critical"),
            "raw_label": int (Isolation Forest prediction: 1 normal, -1 outlier),
            "iso_anomaly_score": float,
            "knn_anomaly_score": float,
            "raw_probability": float (0.0 to 1.0)
        }
    """
    _load_models()

    # Step 1: Base features (raises ValueError if required metrics are missing and allow_imputation=False)
    X_base = _build_base_feature_frame(metrics, allow_imputation=allow_imputation)

    # Step 2: Isolation Forest anomaly score & raw label
    # Note: -score_samples produces positive anomaly magnitude matching training convention
    iso_anomaly_score = float(-_isolation_forest.score_samples(X_base)[0])
    raw_iso_label = int(_isolation_forest.predict(X_base)[0])

    # Step 3: KNN detector anomaly score
    knn_anomaly_score = float(_knn_detector.decision_function(X_base)[0])

    # Step 4: Construct 6-feature DataFrame for XGBoost
    xgb_row = {
        "cpu_percent": float(X_base.at[0, "cpu_percent"]),
        "memory_percent": float(X_base.at[0, "memory_percent"]),
        "latency_ms": float(X_base.at[0, "latency_ms"]),
        "packet_loss_percent": float(X_base.at[0, "packet_loss_percent"]),
        "knn_anomaly_score": knn_anomaly_score,
        "iso_anomaly_score": iso_anomaly_score,
    }
    X_xgb = pd.DataFrame([xgb_row], columns=XGB_FEATURES)

    # Step 5: XGBoost failure-risk probability
    # Model-estimated failure probability from XGBoost classifier
    proba = _xgb_model.predict_proba(X_xgb)
    class_1_prob = float(proba[0, 1])
    failure_probability = max(0.0, min(100.0, class_1_prob * 100.0))

    # Compute genuine tree SHAP contributions via pred_contribs
    contributions = {}
    try:
        booster = _xgb_model.get_booster()
        dmatrix = xgb.DMatrix(X_xgb)
        contrib_raw = booster.predict(dmatrix, pred_contribs=True)
        if len(contrib_raw) > 0:
            c_row = contrib_raw[0]
            for idx, f_name in enumerate(XGB_FEATURES):
                contributions[f_name] = round(float(c_row[idx]), 4)
            if len(c_row) > len(XGB_FEATURES):
                contributions["bias"] = round(float(c_row[-1]), 4)
    except Exception:
        contributions = {f: 0.0 for f in XGB_FEATURES}
        contributions["bias"] = 0.0

    # Step 6: Determine risk level
    risk_level = get_risk_level(failure_probability)

    return {
        "failure_probability": round(failure_probability, 2),
        "risk_level": risk_level,
        "raw_label": raw_iso_label,
        "iso_anomaly_score": round(iso_anomaly_score, 4),
        "knn_anomaly_score": round(knn_anomaly_score, 4),
        "raw_probability": round(class_1_prob, 6),
        "input_cpu": round(float(X_base.at[0, "cpu_percent"]), 2),
        "input_memory": round(float(X_base.at[0, "memory_percent"]), 2),
        "input_latency": round(float(X_base.at[0, "latency_ms"]), 2),
        "input_packet_loss": round(float(X_base.at[0, "packet_loss_percent"]), 2),
        "contributions": contributions,
    }


def predict_security(metrics: dict) -> dict:
    """
    Runs the KNN-based security detector.
    Returns: {"is_suspicious": bool, "raw_label": int/str}
    """
    _load_models()
    X = _build_base_feature_frame(metrics)

    raw_label = _knn_detector.predict(X)[0]

    SUSPICIOUS_VALUES = {1, "1", "suspicious", True, -1}
    is_suspicious = raw_label in SUSPICIOUS_VALUES

    return {
        "is_suspicious": bool(is_suspicious),
        "raw_label": raw_label,
    }