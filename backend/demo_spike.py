"""
Inserts one synthetic, deliberately extreme metrics row for the
current instance, so run_predictions.py has something guaranteed
to score as highly anomalous â€” used for reliable demo/rehearsal
triggering instead of depending on real-time CloudWatch stress data.

This does NOT replace your real monitoring pipeline â€” it's a
demo-only tool. Say so plainly if asked in the viva: this row is
injected to reliably demonstrate the trigger mechanism on stage,
separate from the organic monitoring pipeline already proven working
with real data.
"""

import os
import sys
import subprocess

# Auto-relaunch inside the project ML venv if dependencies are not available in current python
VENV_PYTHON = r"C:\Users\anshu\OneDrive\Desktop\SIH2026\ML\venv\Scripts\python.exe"
if os.path.exists(VENV_PYTHON) and sys.executable.lower() != VENV_PYTHON.lower():
    try:
        import joblib
        import xgboost
        import pandas
    except ImportError:
        result = subprocess.run([VENV_PYTHON, __file__] + sys.argv[1:])
        sys.exit(result.returncode)

# Ensure backend root is on sys.path
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

import psycopg2
from datetime import datetime, timezone
from app.ml.predictor import predict_failure, predict_security

DB_HOST = "multicloud-db.cvs2smawsfl5.ap-south-1.rds.amazonaws.com"
DB_PORT = 5432
DB_NAME = "postgres"
DB_USER = "postgres"
DB_PASSWORD = "DB_PASSWORD"  # Replace with actual password or use environment variable for security

INSTANCE_DB_ID = 1  # the `instances` table row id (not the AWS instance ID)
MODEL_VERSION = "xgb_ensemble_v1"

# Deliberately extreme combination â€” all four signals bad at once,
# which triggers >80% failover decision gate in XGBoost pipeline.
SYNTHETIC_METRICS = {
    "cpu_utilization": 99.9,
    "memory_utilization": 98.5,
    "disk_utilization": 95.0,
    "network_in_mbps": 0.001,
    "network_out_mbps": 0.001,
    "latency_ms": 2500.0,
    "packet_loss_percent": 100.0,
}


def main():
    import urllib.request
    import json

    print("=================================================================")
    print(" DEMO SPIKE INJECTION & ML PREDICTIVE FAILOVER TRIGGER")
    print("=================================================================")

    # First attempt: invoke via Azure VM API endpoint
    api_url = "http://172.198.162.220:8000/api/predictions/inject-spike?auto_migrate=true"
    token = os.getenv("DEMO_TOKEN", "change-me")
    try:
        req = urllib.request.Request(
            api_url,
            data=b"{}",
            headers={"Content-Type": "application/json", "DEMO_TOKEN": token},
            method="POST"
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode())
            print("[SUCCESS] Injected demo spike via Azure VM API:")
            print(f"  - Spike Injected (t0):     {data.get('timestamps', {}).get('spike_injected_t0')}")
            print(f"  - Score Crossed (t1):      {data.get('timestamps', {}).get('score_crossed_t1')}")
            print(f"  - Failure Risk:            {data.get('prediction', {}).get('failure_probability')}% ({data.get('prediction', {}).get('risk_level')})")
            print(f"  - Migration Event ID:      {data.get('migration_event_id')}")
            print(f"  - Migration Status:        {data.get('migration_status')}")
            print(f"  - Cutover Completed (t2):  {data.get('timestamps', {}).get('migration_completed_t2')}")
            print(f"  - Active Writer:           {data.get('active_writer')}")
            return
    except Exception as e:
        print(f"[API INJECTION NOTE] Could not reach endpoint ({e}). Falling back to direct database insertion...")

    conn = psycopg2.connect(host=DB_HOST, port=DB_PORT, dbname=DB_NAME, user=DB_USER, password=DB_PASSWORD)
    cur = conn.cursor()

    now = datetime.now(timezone.utc)

    # 1. Insert synthetic metric row
    cur.execute(
        """INSERT INTO metrics
           (instance_id, "timestamp", cpu_utilization, memory_utilization,
            disk_utilization, network_in_mbps, network_out_mbps,
            latency_ms, packet_loss_percent)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s);""",
        (
            INSTANCE_DB_ID, now,
            SYNTHETIC_METRICS["cpu_utilization"],
            SYNTHETIC_METRICS["memory_utilization"],
            SYNTHETIC_METRICS["disk_utilization"],
            SYNTHETIC_METRICS["network_in_mbps"],
            SYNTHETIC_METRICS["network_out_mbps"],
            SYNTHETIC_METRICS["latency_ms"],
            SYNTHETIC_METRICS["packet_loss_percent"],
        ),
    )
    print(f"[1/3] Synthetic anomalous metrics inserted at {now}.")

    # 2. Run Failure Prediction (Isolation Forest + KNN -> XGBoost)
    failure_result = predict_failure(SYNTHETIC_METRICS)
    print(f"[2/3] Failure Prediction: {failure_result['failure_probability']}% ({failure_result['risk_level']})")
    print(f"      - Isolation Forest Score: {failure_result['iso_anomaly_score']}")
    print(f"      - KNN Anomaly Score: {failure_result['knn_anomaly_score']}")

    cur.execute(
        """INSERT INTO predictions (instance_id, "timestamp", failure_probability, risk_level, model_version)
           VALUES (%s, %s, %s, %s, %s);""",
        (
            INSTANCE_DB_ID,
            now,
            failure_result["failure_probability"],
            failure_result["risk_level"],
            MODEL_VERSION,
        ),
    )
    print(f"      -> Written to predictions table (Risk: {failure_result['failure_probability']}%, Gate: 80%).")

    # 3. Security Check & Alert Dispatch
    security_result = predict_security(SYNTHETIC_METRICS)
    cur.execute(
        """INSERT INTO alerts (instance_id, alert_type, severity, description, detected_at, resolved)
           VALUES (%s, 'anomaly', 'critical', %s, %s, false);""",
        (
            INSTANCE_DB_ID,
            f"XGBoost Failure Risk reached {failure_result['failure_probability']}% (Decision Gate 80.00% breached). Automated failover advised.",
            now,
        ),
    )
    print("[3/3] Critical alert dispatched to alerts table.")

    conn.commit()
    cur.close()
    conn.close()
    print("\n[SUCCESS] Spike injection & ML scoring complete! Refresh the frontend to observe auto-failover.")


if __name__ == "__main__":
    main()
