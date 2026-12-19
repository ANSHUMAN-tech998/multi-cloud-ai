"""
Step 6: Shadow Mode Scoring Engine.
===================================
Scores telemetry rows using the retrained candidate version in parallel with v1.
Outputs scores to separate shadow fields:
    `v2_risk_score`
    `model_version_shadow`

Guarantees:
- UI continues to display v1.
- Failover wiring is isolated and does not read v2.
- Telemetry evaluation is idempotent.
"""

import os
import joblib
import numpy as np
import pandas as pd
import xgboost as xgb
from typing import Dict, Any, Optional, Tuple

from ml.retrain.config import (
    MODELS_DIR,
    BASE_FEATURES,
    XGB_FEATURES,
    V1_BACKEND_ML_DIR,
)

# Cache loaded shadow artifacts in memory
_CACHED_SHADOW_ARTIFACTS: Dict[str, Dict[str, Any]] = {}


def load_shadow_version(version: str = "v2") -> Dict[str, Any]:
    """Loads artifacts for the designated shadow version."""
    global _CACHED_SHADOW_ARTIFACTS
    if version in _CACHED_SHADOW_ARTIFACTS:
        return _CACHED_SHADOW_ARTIFACTS[version]

    version_dir = os.path.join(MODELS_DIR, version)
    scaler_path = os.path.join(version_dir, "robust_scaler.pkl")
    iso_path = os.path.join(version_dir, "isolation_forest.pkl")
    knn_path = os.path.join(version_dir, "knn_detector.pkl")
    xgb_path = os.path.join(version_dir, "xgboost_model.json")

    # If version dir does not exist in ml/models, check backend/app/ml as v2 fallback
    if not os.path.exists(version_dir):
        alt_scaler = os.path.join(V1_BACKEND_ML_DIR, f"robust_scaler_{version}.pkl")
        alt_iso = os.path.join(V1_BACKEND_ML_DIR, f"isolation_forest_{version}.pkl")
        alt_knn = os.path.join(V1_BACKEND_ML_DIR, f"knn_detector_{version}.pkl")
        alt_xgb = os.path.join(V1_BACKEND_ML_DIR, f"xgboost_model_{version}.json")

        if os.path.exists(alt_xgb):
            scaler_path, iso_path, knn_path, xgb_path = alt_scaler, alt_iso, alt_knn, alt_xgb
        else:
            raise FileNotFoundError(f"Shadow model artifacts for version '{version}' not found in {version_dir}")

    scaler = joblib.load(scaler_path)
    iso = joblib.load(iso_path)
    knn = joblib.load(knn_path)
    model = xgb.XGBClassifier()
    model.load_model(xgb_path)

    artifacts = {
        "scaler": scaler,
        "iso": iso,
        "knn": knn,
        "xgb": model,
        "version": version,
    }
    _CACHED_SHADOW_ARTIFACTS[version] = artifacts
    return artifacts


def predict_shadow_row(
    telemetry: Dict[str, Any],
    version: str = "v2",
) -> Dict[str, Any]:
    """
    Evaluates a single telemetry row in shadow mode.
    Returns:
        v2_risk_score: float (0.0 to 100.0)
        model_version_shadow: str (e.g. 'v2')
        v2_iso_score: float
        v2_knn_score: float
    """
    artifacts = load_shadow_version(version)
    scaler = artifacts["scaler"]
    iso = artifacts["iso"]
    knn = artifacts["knn"]
    model = artifacts["xgb"]

    # Extract 4 base features with alias normalization
    cpu = telemetry.get("cpu_percent", telemetry.get("cpu_utilization", 0.0))
    mem = telemetry.get("memory_percent", telemetry.get("memory_utilization", 0.0))
    lat = telemetry.get("latency_ms", 0.0)
    pkt = telemetry.get("packet_loss_percent", telemetry.get("packet_loss", 0.0))

    raw_features = np.array([[float(cpu), float(mem), float(lat), float(pkt)]])

    # 1. Scale with candidate RobustScaler
    scaled_features = scaler.transform(raw_features)

    # 2. Evaluate detectors
    iso_score = float(-iso.score_samples(scaled_features)[0])
    knn_score = float(knn.decision_function(scaled_features)[0])

    # 3. Assemble 6 features for XGBoost
    xgb_features = np.array([[
        float(cpu),
        float(mem),
        float(lat),
        float(pkt),
        knn_score,
        iso_score,
    ]])

    prob = float(model.predict_proba(xgb_features)[0, 1]) * 100.0

    return {
        "v2_risk_score": round(prob, 2),
        "model_version_shadow": version,
        "v2_iso_score": round(iso_score, 4),
        "v2_knn_score": round(knn_score, 4),
    }


def score_shadow_dataframe(
    df: pd.DataFrame,
    version: str = "v2",
) -> pd.DataFrame:
    """
    Evaluates an entire dataframe in shadow mode, appending shadow columns:
    `v2_risk_score`, `model_version_shadow`, `v2_iso_score`, `v2_knn_score`.
    """
    artifacts = load_shadow_version(version)
    scaler = artifacts["scaler"]
    iso = artifacts["iso"]
    knn = artifacts["knn"]
    model = artifacts["xgb"]

    df_out = df.copy()
    X_raw = df_out[BASE_FEATURES].values.astype(float)
    X_scaled = scaler.transform(X_raw)

    iso_scores = -iso.score_samples(X_scaled)
    knn_scores = knn.decision_function(X_scaled)

    X_xgb = np.column_stack([X_raw, knn_scores, iso_scores])
    probs = model.predict_proba(X_xgb)[:, 1] * 100.0

    df_out["v2_risk_score"] = np.round(probs, 2)
    df_out["model_version_shadow"] = version
    df_out["v2_iso_score"] = np.round(iso_scores, 4)
    df_out["v2_knn_score"] = np.round(knn_scores, 4)

    return df_out
