
import joblib
import xgboost as xgb
import pandas as pd

# Load models once at import time
knn_detector = joblib.load("knn_detector.pkl")
iso = joblib.load("isolation_forest.pkl")

xgb_model = xgb.XGBClassifier()
xgb_model.load_model("xgboost_model.json")

FEATURES = ["cpu_percent", "memory_percent", "latency_ms", "packet_loss_percent"]
RISK_THRESHOLD = 0.41  # from Week 1 precision-recall analysis

def predict_failure_risk(cpu_percent: float, memory_percent: float,
                          latency_ms: float, packet_loss_percent: float) -> dict:
    """
    Returns a dict with the raw risk score (0.0-1.0) and a binary migrate decision,
    based on the Week 1 validated threshold.
    """
    X = pd.DataFrame([{
        "cpu_percent": cpu_percent,
        "memory_percent": memory_percent,
        "latency_ms": latency_ms,
        "packet_loss_percent": packet_loss_percent
    }])

    X["knn_anomaly_score"] = knn_detector.decision_function(X[FEATURES])
    X["iso_anomaly_score"] = -iso.score_samples(X[FEATURES])

    risk_score = float(xgb_model.predict_proba(X)[:, 1][0])

    return {
        "risk_score": round(risk_score, 4),
        "migrate_recommended": risk_score >= RISK_THRESHOLD
    }
