"""
Detector Calibration Script.
Scores healthy baseline data to generate empirical percentiles (p5, p25, p50, p75, p95, p99)
for Isolation Forest and KNN anomaly detectors.
Outputs:
  - backend/app/ml/calibration.json
  - frontend/src/data/calibration.json
"""

import os
import json
import urllib.request
from datetime import datetime, timezone
import numpy as np

# Ensure backend root is in sys.path
import sys
BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(BASE_DIR, "backend"))

from app.ml.predictor import predict_failure


def calibrate_detectors(mumbai_url: str = "http://3.109.208.42:8000"):
    print("=" * 70)
    print("Multi-Cloud AI Detector Calibration Pipeline")
    print("=" * 70)

    # 1. Fetch live telemetry from RDS
    endpoint = f"{mumbai_url}/api/metrics/?limit=1000"
    print(f"Fetching telemetry records from {endpoint}...")
    try:
        req = urllib.request.Request(endpoint, headers={"Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=8) as resp:
            metrics = json.loads(resp.read().decode())
    except Exception as e:
        print(f"Error fetching metrics from endpoint: {e}")
        metrics = []

    print(f"Total raw metrics retrieved: {len(metrics)}")

    # 2. Filter for genuine healthy baseline rows
    # Exclude simulated anomalies, spikes, and rows with missing data
    healthy_rows = []
    for m in metrics:
        lat = m.get("latency_ms")
        cpu = m.get("cpu_utilization")
        mem = m.get("memory_utilization")
        loss = m.get("packet_loss_percent", 0.0)

        if lat is not None and cpu is not None and mem is not None:
            # Healthy bounds: latency < 100ms, packet loss < 5%, cpu < 75%
            if float(lat) < 100.0 and float(loss or 0.0) < 5.0 and float(cpu) < 75.0:
                healthy_rows.append(m)

    sample_size = len(healthy_rows)
    print(f"Healthy baseline sample size: {sample_size} records")

    if sample_size < 200:
        print(f"Warning: Sample size ({sample_size}) is below minimum requirement of 200.")
        status_flag = "insufficient_sample"
    else:
        status_flag = "calibrated"

    iso_scores = []
    knn_scores = []
    risk_scores = []

    for m in healthy_rows:
        feat = {
            "cpu_utilization": float(m["cpu_utilization"]),
            "memory_utilization": float(m["memory_utilization"]),
            "latency_ms": float(m["latency_ms"]),
            "packet_loss_percent": float(m.get("packet_loss_percent") or 0.0),
        }
        try:
            pred = predict_failure(feat, allow_imputation=False)
            iso_scores.append(pred["iso_anomaly_score"])
            knn_scores.append(pred["knn_anomaly_score"])
            risk_scores.append(pred["failure_probability"])
        except Exception as err:
            continue

    iso_arr = np.array(iso_scores)
    knn_arr = np.array(knn_scores)

    def calc_percentiles(arr):
        if len(arr) == 0:
            return {}
        p5, p25, p50, p75, p95, p99 = np.percentile(arr, [5, 25, 50, 75, 95, 99])
        return {
            "min": round(float(arr.min()), 4),
            "p5": round(float(p5), 4),
            "p25": round(float(p25), 4),
            "p50": round(float(p50), 4),
            "p75": round(float(p75), 4),
            "p95": round(float(p95), 4),
            "p99": round(float(p99), 4),
            "max": round(float(arr.max()), 4),
            "mean": round(float(arr.mean()), 4),
            "std": round(float(arr.std()), 4),
        }

    calibration_data = {
        "status": status_flag,
        "date": datetime.now(timezone.utc).isoformat(),
        "data_source": "live_healthy_telemetry",
        "sample_size": sample_size,
        "min_sample_size": 200,
        "isolation_forest": {
            **calc_percentiles(iso_arr),
            "direction": "higher_is_more_anomalous",
            "score_definition": "-score_samples (unsupervised tree partition isolation depth)",
            "gate_percentile": "p95",
            "baseline_band": "p25 - p75"
        },
        "knn": {
            **calc_percentiles(knn_arr),
            "direction": "higher_is_more_anomalous",
            "score_definition": "decision_function (k-nearest neighbors Euclidean distance)",
            "gate_percentile": "p95",
            "baseline_band": "p25 - p75"
        }
    }

    # Save to backend
    backend_out = os.path.join(BASE_DIR, "backend", "app", "ml", "calibration.json")
    os.makedirs(os.path.dirname(backend_out), exist_ok=True)
    with open(backend_out, "w") as f:
        json.dump(calibration_data, f, indent=2)
    print(f"Saved calibration file to: {backend_out}")

    # Save to frontend
    frontend_out = os.path.join(BASE_DIR, "frontend", "src", "data", "calibration.json")
    os.makedirs(os.path.dirname(frontend_out), exist_ok=True)
    with open(frontend_out, "w") as f:
        json.dump(calibration_data, f, indent=2)
    print(f"Saved calibration file to: {frontend_out}")

    print("\nCalibration Results Summary:")
    print(json.dumps(calibration_data, indent=2))
    return calibration_data


if __name__ == "__main__":
    calibrate_detectors()
