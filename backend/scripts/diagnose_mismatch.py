from pathlib import Path
import sys
from dotenv import load_dotenv

backend_dir = Path(r"c:\Users\anshu\OneDrive\Desktop\Multi-Cloud-AI\backend")
load_dotenv(backend_dir / ".env")
sys.path.insert(0, str(backend_dir))

from app.database import aws_engine, azure_engine
from sqlalchemy import text

def diagnose():
    with aws_engine.connect() as aws_c, azure_engine.connect() as az_c:
        # Check cluster_coordination on both
        print("=== CLUSTER COORDINATION ===")
        coord_aws = aws_c.execute(text("SELECT * FROM cluster_coordination WHERE id = 1;")).mappings().first()
        coord_az = az_c.execute(text("SELECT * FROM cluster_coordination WHERE id = 1;")).mappings().first()
        print("AWS coordination:", dict(coord_aws) if coord_aws else "None")
        print("Azure coordination:", dict(coord_az) if coord_az else "None")

        # Check sync history
        print("\n=== DATABASE SYNC HISTORY (Azure) ===")
        hist = az_c.execute(text("SELECT * FROM database_sync_history ORDER BY id DESC LIMIT 5;")).mappings().all()
        for h in hist:
            print(" ", dict(h))

        # Check metrics min/max
        print("\n=== METRICS ANALYSIS ===")
        aws_m = aws_c.execute(text("SELECT min(id), max(id), count(*) FROM metrics;")).fetchone()
        az_m = az_c.execute(text("SELECT min(id), max(id), count(*) FROM metrics;")).fetchone()
        print(f"AWS Metrics: min_id={aws_m[0]}, max_id={aws_m[1]}, count={aws_m[2]}")
        print(f"Azure Metrics: min_id={az_m[0]}, max_id={az_m[1]}, count={az_m[2]}")

        # Check predictions min/max
        print("\n=== PREDICTIONS ANALYSIS ===")
        aws_p = aws_c.execute(text("SELECT min(id), max(id), count(*) FROM predictions;")).fetchone()
        az_p = az_c.execute(text("SELECT min(id), max(id), count(*) FROM predictions;")).fetchone()
        print(f"AWS Predictions: min_id={aws_p[0]}, max_id={aws_p[1]}, count={aws_p[2]}")
        print(f"Azure Predictions: min_id={az_p[0]}, max_id={az_p[1]}, count={az_p[2]}")

        # Missing metrics: Check IDs on AWS that are not on Azure
        missing_m = aws_c.execute(text("SELECT id, instance_id, timestamp, created_at FROM metrics WHERE id > :max_az_id ORDER BY id LIMIT 10;"), {"max_az_id": az_m[1] or 0}).fetchall()
        print(f"\nSample AWS metrics with id > max Azure id ({az_m[1]}):")
        for m in missing_m:
            print(" ", m)

        # Missing predictions: Check IDs on AWS that are not on Azure
        missing_p = aws_c.execute(text("SELECT id, instance_id, timestamp, failure_probability, risk_level, created_at FROM predictions WHERE id > :max_az_id ORDER BY id LIMIT 10;"), {"max_az_id": az_p[1] or 0}).fetchall()
        print(f"\nSample AWS predictions with id > max Azure id ({az_p[1]}):")
        for p in missing_p:
            print(" ", p)

        # Check if any Azure metric ID is NOT in AWS
        az_extra_m = az_c.execute(text("SELECT count(*) FROM metrics WHERE id > :max_aws_id;"), {"max_aws_id": aws_m[1] or 0}).scalar()
        print(f"\nAzure metrics with id > max AWS id: {az_extra_m}")

        # Check if any Azure prediction ID is NOT in AWS
        az_extra_p = az_c.execute(text("SELECT count(*) FROM predictions WHERE id > :max_aws_id;"), {"max_aws_id": aws_p[1] or 0}).scalar()
        print(f"Azure predictions with id > max AWS id: {az_extra_p}")

if __name__ == "__main__":
    diagnose()
