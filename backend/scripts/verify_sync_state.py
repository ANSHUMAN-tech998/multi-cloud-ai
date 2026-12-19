import sys
from pathlib import Path
from dotenv import load_dotenv

backend_dir = Path(__file__).resolve().parents[1]
load_dotenv(backend_dir / ".env")
sys.path.insert(0, str(backend_dir))

from app.database import aws_engine, azure_engine
from sqlalchemy import text

TABLE_ORDER = [
    "users", "cloud_regions", "applications", "instances",
    "transaction_journal", "migration_events", "alerts",
    "metrics", "predictions", "migration_steps",
    "ai_reports", "latest_organic_metrics",
]

def main():
    print("=" * 65)
    print("VERIFYING POST-COMMIT AWS <-> AZURE SYNCHRONIZATION STATE")
    print("=" * 65)

    with aws_engine.connect() as aws_c, azure_engine.connect() as az_c:
        mismatches = 0
        total_aws = 0
        total_az = 0
        print(f"{'Table Name':<25} | {'AWS':<8} | {'Azure':<8} | Status")
        print("-" * 55)
        for t in TABLE_ORDER:
            aws_n = aws_c.execute(text(f"SELECT count(*) FROM {t}")).scalar()
            az_n = az_c.execute(text(f"SELECT count(*) FROM {t}")).scalar()
            total_aws += aws_n
            total_az += az_n
            status = "MATCH" if aws_n == az_n else "DIFF"
            if status == "DIFF":
                mismatches += 1
            print(f"{t:<25} | {aws_n:<8} | {az_n:<8} | {status}")
        print("-" * 55)
        print(f"TOTAL: AWS={total_aws} | Azure={total_az} | Mismatches={mismatches}")

        print("\n" + "=" * 65)
        print("AZURE AUTO-INCREMENT SEQUENCES VERIFICATION")
        print("=" * 65)
        seqs = az_c.execute(text("SELECT sequencename, last_value FROM pg_sequences")).fetchall()
        all_999m = True
        for s, v in sorted(seqs):
            is_ok = (v is not None and v >= 999999999)
            if not is_ok:
                all_999m = False
            print(f"  {s:<30}: {v} {'(OK >= 1,000,000,000 reservation)' if is_ok else '(UNEXPECTED!)'}")

        print(f"\nAll {len(seqs)} Azure sequences reserved at >= 999999999: {all_999m}")

if __name__ == "__main__":
    main()
