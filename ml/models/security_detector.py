
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

SECURITY_FEATURES = ["failed_logins", "access_hour", "data_transfer_mb"]

def train_security_detector(training_logs: pd.DataFrame, contamination=0.03):
    """
    training_logs must contain columns: failed_logins, access_hour, data_transfer_mb
    Returns a fitted IsolationForest model.
    """
    detector = IsolationForest(contamination=contamination, random_state=42)
    detector.fit(training_logs[SECURITY_FEATURES])
    return detector

def detect_security_anomaly(detector, failed_logins: float, access_hour: float, data_transfer_mb: float) -> dict:
    """
    Scores a single access event. Returns anomaly flag + score.
    """
    X = pd.DataFrame([{
        "failed_logins": failed_logins,
        "access_hour": access_hour,
        "data_transfer_mb": data_transfer_mb
    }])
    flag = detector.predict(X)[0] == -1
    score = -detector.score_samples(X)[0]
    return {"anomaly_flag": bool(flag), "anomaly_score": round(float(score), 4)}
