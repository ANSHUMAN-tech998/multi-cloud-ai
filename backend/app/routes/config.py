import os
from fastapi import APIRouter

router = APIRouter()

@router.get("/settings")
def get_system_settings():
    """
    Returns global system configuration settings.
    FAILOVER_RISK_THRESHOLD is read from environment variable (default 80.0),
    providing a single source of truth across scoring alerts, controller, and UI.
    """
    threshold = float(os.getenv("FAILOVER_RISK_THRESHOLD", "80.0"))
    debounce = float(os.getenv("FAILOVER_DEBOUNCE_SECONDS", "10.0"))
    max_lag = float(os.getenv("MAX_REPLICATION_LAG_SECONDS", "30.0"))
    primary_region = os.getenv("PRIMARY_REGION", "ap-south-1")
    standby_region = os.getenv("STANDBY_REGION", "ap-southeast-1")

    return {
        "FAILOVER_RISK_THRESHOLD": threshold,
        "FAILOVER_DEBOUNCE_SECONDS": debounce,
        "MAX_REPLICATION_LAG_SECONDS": max_lag,
        "PRIMARY_REGION": primary_region,
        "STANDBY_REGION": standby_region,
        "MODEL_VERSION": "xgb_ensemble_v1",
        "FEATURE_NAMES": [
            "cpu_utilization",
            "memory_utilization",
            "latency_ms",
            "packet_loss_percent"
        ],
        "ANOMALY_DETECTORS": [
            "isolation_forest",
            "knn"
        ]
    }
