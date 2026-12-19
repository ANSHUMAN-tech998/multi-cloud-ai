"""
Reads the most recent metrics row for the instance, runs the multi-model
failure prediction pipeline (Isolation Forest + KNN -> XGBoost) and security
detector, and writes results into the `predictions` and `alerts` tables.

Run this the same way as aws_metrics.py â€” ideally right after it, so
predictions are based on fresh data:
    python aws_metrics.py
    python run_predictions.py
"""

import psycopg2
from app.ml.predictor import predict_failure, predict_security

DB_HOST = "multicloud-db.cvs2smawsfl5.ap-south-1.rds.amazonaws.com"
DB_PORT = 5432
DB_NAME = "postgres"
DB_USER = "postgres"
DB_PASSWORD = os.environ["DB_PASSWORD"]

INSTANCE_ID = "i-007480acd227f8f44"
REGION_CODE = "ap-south-1"
MODEL_VERSION = "xgb_ensemble_v1"


def get_latest_metrics_row(cur, cloud_instance_id, region_code):
    cur.execute(
        """
        SELECT m.id, m.instance_id, m."timestamp", m.cpu_utilization,
               m.memory_utilization, m.disk_utilization,
               m.network_in_mbps, m.network_out_mbps, m.latency_ms,
               m.packet_loss_percent
        FROM metrics m
        JOIN instances i ON i.id = m.instance_id
        JOIN cloud_regions r ON r.id = i.region_id
        WHERE i.cloud_instance_id = %s AND r.region_code = %s
        ORDER BY m."timestamp" DESC
        LIMIT 1;
        """,
        (cloud_instance_id, region_code),
    )
    row = cur.fetchone()
    if row is None:
        return None
    return {
        "metric_id": row[0],
        "instance_id": row[1],
        "timestamp": row[2],
        "cpu_utilization": row[3],
        "memory_utilization": row[4],
        "disk_utilization": row[5],
        "network_in_mbps": row[6],
        "network_out_mbps": row[7],
        "latency_ms": row[8],
        "packet_loss_percent": row[9],
    }


def main():
    conn = psycopg2.connect(host=DB_HOST, port=DB_PORT, dbname=DB_NAME, user=DB_USER, password=DB_PASSWORD)
    cur = conn.cursor()

    latest = get_latest_metrics_row(cur, INSTANCE_ID, REGION_CODE)
    if latest is None:
        print("No metrics found yet â€” run aws_metrics.py first.")
        cur.close()
        conn.close()
        return

    print(f"Using metrics from {latest['timestamp']} (instance_id={latest['instance_id']})")

    # ---- Failure prediction (Isolation Forest + KNN -> XGBoost) ----
    failure_result = predict_failure(latest)
    print(f"Isolation Forest anomaly score: {failure_result['iso_anomaly_score']} (raw label: {failure_result['raw_label']})")
    print(f"KNN anomaly score: {failure_result['knn_anomaly_score']}")
    print(f"Failure prediction: {failure_result['failure_probability']}% ({failure_result['risk_level']})")

    cur.execute(
        """INSERT INTO predictions (instance_id, "timestamp", failure_probability, risk_level, model_version)
           VALUES (%s, %s, %s, %s, %s);""",
        (
            latest["instance_id"],
            latest["timestamp"],
            failure_result["failure_probability"],
            failure_result["risk_level"],
            MODEL_VERSION,
        ),
    )
    print("Prediction written to predictions table.")

    # ---- Security check ----
    security_result = predict_security(latest)
    print(f"Security check: {'SUSPICIOUS' if security_result['is_suspicious'] else 'normal'} "
          f"[raw label: {security_result['raw_label']}]")

    if security_result["is_suspicious"]:
        cur.execute(
            """INSERT INTO alerts (instance_id, alert_type, severity, description)
               VALUES (%s, 'security', 'warning', %s);""",
            (latest["instance_id"], f"KNN detector flagged anomalous activity (raw label: {security_result['raw_label']})"),
        )
        print("Security alert written to alerts table.")
    else:
        print("No security alert (activity looks normal).")

    conn.commit()
    cur.close()
    conn.close()
    print("Done.")


if __name__ == "__main__":
    main()
