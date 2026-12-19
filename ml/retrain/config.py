"""
Configuration and Constants for Model Retraining Pipeline.
==========================================================
Enforces version pinning, safety boundaries, and reproducible paths.
"""

import os
import sys

# Paths
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ML_DIR = os.path.join(PROJECT_ROOT, "ml")
MODELS_DIR = os.path.join(ML_DIR, "models")
REPORTS_DIR = os.path.join(ML_DIR, "reports")
CONFIG_DIR = os.path.join(ML_DIR, "config")
BACKEND_DIR = os.path.join(PROJECT_ROOT, "backend")
V1_BACKEND_ML_DIR = os.path.join(BACKEND_DIR, "app", "ml")

# Active Model Config File
ACTIVE_CONFIG_PATH = os.path.join(CONFIG_DIR, "model_config.json")

# Data Extraction & Filtering
DEFAULT_EXTRACTION_DAYS = 14
DEFAULT_MIN_CLEAN_ROWS = 2000
INCIDENT_EXCLUSION_MINUTES = 30
INCIDENT_V1_RISK_THRESHOLD = 50.0
MAD_THRESHOLD_MULTIPLIER = 6.0
MIN_MAD_EPSILON = 1e-6

# Failure Labeling & Scenarios
PREDICTION_HORIZON_MINUTES = 15
SCENARIO_RAMP_MINUTES = 30
TRANSIENT_SPIKE_MAX_WINDOWS = 3

# Pinned Dependencies
PINNED_SKLEARN_VERSION = "1.6.1"

# Feature Ordering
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

# Monotone Constraints: +1 indicates failure probability must be non-decreasing with feature
MONOTONE_CONSTRAINTS = (1, 1, 1, 1, 1, 1)

# Default Random Seed for Deterministic Output
DEFAULT_RANDOM_SEED = 42
