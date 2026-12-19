
import os
import sys
import subprocess

# Auto-relaunch inside project venv if psycopg2 is missing
VENV_PYTHON = r"C:\Users\anshu\OneDrive\Desktop\SIH2026\ML\venv\Scripts\python.exe"
if os.path.exists(VENV_PYTHON) and sys.executable.lower() != VENV_PYTHON.lower():
    try:
        import psycopg2
    except ImportError:
        result = subprocess.run([VENV_PYTHON, __file__] + sys.argv[1:])
        sys.exit(result.returncode)

import psycopg2

DB_HOST = "multicloud-db.cvs2smawsfl5.ap-south-1.rds.amazonaws.com"
DB_PORT = 5432
DB_NAME = "postgres"
DB_USER = "postgres"
DB_PASSWORD = os.environ["DB_PASSWORD"]

def main():
    print("Connecting to PostgreSQL to reset demo metrics...")
    conn = psycopg2.connect(
        host=DB_HOST,
        port=DB_PORT,
        dbname=DB_NAME,
        user=DB_USER,
        password=DB_PASSWORD
    )
    cur = conn.cursor()

    # 1. Delete synthetic spike rows from metrics table
    cur.execute("DELETE FROM metrics WHERE latency_ms >= 1000 AND packet_loss_percent >= 50;")
    deleted_metrics = cur.rowcount

    # 2. Delete synthetic critical failure prediction rows from predictions table
    cur.execute("DELETE FROM predictions WHERE failure_probability >= 80;")
    deleted_predictions = cur.rowcount

    conn.commit()
    cur.close()
    conn.close()

    print(f"[RESET SUCCESS] Removed {deleted_metrics} spike metric rows and {deleted_predictions} critical prediction rows.")
    print("Database is now restored to genuine CloudWatch telemetry from aws_metrics.py.")

if __name__ == "__main__":
    main()

