"""
Step 5: Model Artifact Versioning and Manifest Engine.
======================================================
Writes trained artifacts to ml/models/vN/.
Guarantees immutability: never overwrites an existing version.
Generates SHA-256 cryptographic hashes for every saved artifact in manifest.json.
"""

import os
import re
import sys
import json
import joblib
import hashlib
import sklearn
import numpy as np
import pandas as pd
import xgboost as xgb
import pyod
from datetime import datetime, timezone
from typing import Dict, Any, Optional, Tuple

from ml.retrain.config import (
    MODELS_DIR,
    PINNED_SKLEARN_VERSION,
)


def compute_file_sha256(filepath: str) -> str:
    """Calculates SHA-256 hexadecimal hash for a file."""
    sha256 = hashlib.sha256()
    with open(filepath, "rb") as f:
        while chunk := f.read(65536):
            sha256.update(chunk)
    return sha256.hexdigest()


def get_next_version_string(target_version: Optional[str] = None) -> str:
    """
    Finds the next available version directory under ml/models/.
    Defaults to v2 if no versioned subdirectories exist.
    """
    if target_version:
        return target_version

    os.makedirs(MODELS_DIR, exist_ok=True)
    existing_dirs = [
        d for d in os.listdir(MODELS_DIR)
        if os.path.isdir(os.path.join(MODELS_DIR, d)) and re.match(r"^v\d+$", d)
    ]

    if not existing_dirs:
        return "v2"

    version_numbers = [int(re.sub(r"\D", "", d)) for d in existing_dirs]
    next_num = max(version_numbers) + 1
    return f"v{next_num}"


def save_versioned_artifacts(
    version: str,
    scaler,
    iso_forest,
    knn_detector,
    xgb_model: xgb.XGBClassifier,
    calibration_data: Dict[str, Any],
    row_counts: Dict[str, int],
    exclusion_counts: Dict[str, Any],
    validation_metrics: Dict[str, Any],
    empirical_baseline: Dict[str, Any],
    data_window_days: int = 14,
) -> Tuple[str, Dict[str, Any]]:
    """
    Saves all model artifacts to ml/models/vN/ and writes a cryptographic manifest.json.
    Raises FileExistsError if version directory already exists.
    """
    version_dir = os.path.join(MODELS_DIR, version)
    if os.path.exists(version_dir):
        raise FileExistsError(
            f"Immutability Violation: Version directory {version_dir} already exists. "
            f"Overwriting previous model versions is strictly prohibited."
        )

    os.makedirs(version_dir, exist_ok=False)

    # File paths
    scaler_path = os.path.join(version_dir, "robust_scaler.pkl")
    iso_path = os.path.join(version_dir, "isolation_forest.pkl")
    knn_path = os.path.join(version_dir, "knn_detector.pkl")
    xgb_path = os.path.join(version_dir, "xgboost_model.json")
    calib_path = os.path.join(version_dir, "calibration.json")
    manifest_path = os.path.join(version_dir, "manifest.json")

    # 1. Save artifact files
    joblib.dump(scaler, scaler_path)
    joblib.dump(iso_forest, iso_path)
    joblib.dump(knn_detector, knn_path)
    xgb_model.save_model(xgb_path)

    with open(calib_path, "w") as f:
        json.dump(calibration_data, f, indent=2)

    # 2. Compute SHA-256 for saved artifact files
    hashes = {
        "robust_scaler.pkl": compute_file_sha256(scaler_path),
        "isolation_forest.pkl": compute_file_sha256(iso_path),
        "knn_detector.pkl": compute_file_sha256(knn_path),
        "xgboost_model.json": compute_file_sha256(xgb_path),
        "calibration.json": compute_file_sha256(calib_path),
    }

    # 3. Construct manifest
    manifest = {
        "model_version": version,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "data_window_days": data_window_days,
        "package_versions": {
            "scikit_learn": sklearn.__version__,
            "xgboost": xgb.__version__,
            "pyod": pyod.__version__,
            "numpy": np.__version__,
            "pandas": pd.__version__,
            "python": sys.version,
        },
        "row_counts": row_counts,
        "exclusion_counts": exclusion_counts,
        "validation_metrics": validation_metrics,
        "empirical_baseline_measured": empirical_baseline,
        "file_hashes_sha256": hashes,
    }

    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)

    return version_dir, manifest
