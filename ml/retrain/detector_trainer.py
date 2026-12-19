"""
Step 3: Unsupervised Anomaly Detectors Training Engine.
======================================================
Fits RobustScaler, IsolationForest, and PyOD KNN on healthy telemetry only.
Guarantees identical scaler transform at training and inference.
Pins scikit-learn 1.6.1.
"""

import sklearn
import numpy as np
import pandas as pd
from typing import Tuple, Dict, Any
from sklearn.preprocessing import RobustScaler
from sklearn.ensemble import IsolationForest
from pyod.models.knn import KNN

from ml.retrain.config import (
    PINNED_SKLEARN_VERSION,
    BASE_FEATURES,
    DEFAULT_RANDOM_SEED,
)


def verify_sklearn_version():
    """Ensures scikit-learn version matches the Docker image pin."""
    actual = sklearn.__version__
    if actual != PINNED_SKLEARN_VERSION:
        raise RuntimeError(
            f"scikit-learn version mismatch: expected {PINNED_SKLEARN_VERSION}, found {actual}. "
            f"Docker image requires pinned version {PINNED_SKLEARN_VERSION}."
        )


def fit_detectors(
    healthy_telemetry: pd.DataFrame,
    random_seed: int = DEFAULT_RANDOM_SEED,
) -> Tuple[RobustScaler, IsolationForest, KNN]:
    """
    Fits RobustScaler, IsolationForest, and KNN exclusively on healthy rows.
    """
    verify_sklearn_version()

    X_healthy = healthy_telemetry[BASE_FEATURES].values.astype(float)

    # 1. Fit RobustScaler
    scaler = RobustScaler()
    X_scaled = scaler.fit_transform(X_healthy)

    # 2. Fit IsolationForest (scikit-learn 1.6.1)
    iso = IsolationForest(
        n_estimators=100,
        contamination=0.01,
        random_state=random_seed,
        n_jobs=-1,
    )
    iso.fit(X_scaled)

    # 3. Fit PyOD KNN
    knn = KNN(
        contamination=0.01,
        method="largest",
        n_neighbors=15,
        n_jobs=-1,
    )
    knn.fit(X_scaled)

    return scaler, iso, knn


def score_anomalies(
    scaler: RobustScaler,
    iso: IsolationForest,
    knn: KNN,
    telemetry_features: np.ndarray,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Calculates anomaly scores for raw telemetry:
    - Scales features with the fitted RobustScaler
    - Calculates IsolationForest anomaly score: higher = more anomalous (-score_samples)
    - Calculates KNN anomaly score: higher = more anomalous (decision_function)
    """
    X_scaled = scaler.transform(telemetry_features)
    iso_scores = -iso.score_samples(X_scaled)
    knn_scores = knn.decision_function(X_scaled)
    return iso_scores, knn_scores
