"""
Database Migration Runner for Multi-Cloud-AI.

Can be run directly via:
    python -m app.migrate
Or inside Docker container:
    docker exec -it multicloud-backend python -m app.migrate
"""

import os
import psycopg2
from app.cloud.aws_metrics import _normalise_db_url

MIGRATION_SQL = """
BEGIN;

DO $$
DECLARE
    deleted_count INTEGER;
BEGIN
    -- 1. Deduplicate predictions keeping the record with highest ID
    DELETE FROM predictions
    WHERE id NOT IN (
        SELECT MAX(id)
        FROM predictions
        GROUP BY instance_id, "timestamp"
    );
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RAISE NOTICE '[Migration 001] Removed % duplicate prediction row(s).', deleted_count;

    -- 2. Add Unique Constraint if not already present
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'predictions_instance_id_timestamp_key'
    ) THEN
        ALTER TABLE predictions
        ADD CONSTRAINT predictions_instance_id_timestamp_key UNIQUE (instance_id, "timestamp");
        RAISE NOTICE '[Migration 001] Created unique constraint predictions_instance_id_timestamp_key.';
    ELSE
        RAISE NOTICE '[Migration 001] Unique constraint already exists, skipping.';
    END IF;

    -- 3. Migration 002: Add detail logging columns
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'predictions' AND column_name = 'iso_anomaly_score'
    ) THEN
        ALTER TABLE predictions ADD COLUMN iso_anomaly_score NUMERIC(8, 4);
        RAISE NOTICE '[Migration 002] Added column iso_anomaly_score.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'predictions' AND column_name = 'knn_anomaly_score'
    ) THEN
        ALTER TABLE predictions ADD COLUMN knn_anomaly_score NUMERIC(10, 4);
        RAISE NOTICE '[Migration 002] Added column knn_anomaly_score.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'predictions' AND column_name = 'input_cpu'
    ) THEN
        ALTER TABLE predictions ADD COLUMN input_cpu NUMERIC(5, 2);
        RAISE NOTICE '[Migration 002] Added column input_cpu.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'predictions' AND column_name = 'input_memory'
    ) THEN
        ALTER TABLE predictions ADD COLUMN input_memory NUMERIC(5, 2);
        RAISE NOTICE '[Migration 002] Added column input_memory.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'predictions' AND column_name = 'input_latency'
    ) THEN
        ALTER TABLE predictions ADD COLUMN input_latency NUMERIC(8, 2);
        RAISE NOTICE '[Migration 002] Added column input_latency.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'predictions' AND column_name = 'input_packet_loss'
    ) THEN
        ALTER TABLE predictions ADD COLUMN input_packet_loss NUMERIC(5, 2);
        RAISE NOTICE '[Migration 002] Added column input_packet_loss.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'predictions' AND column_name = 'contributions'
    ) THEN
        ALTER TABLE predictions ADD COLUMN contributions JSONB;
        RAISE NOTICE '[Migration 002] Added column contributions.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'predictions' AND column_name = 'is_imputed'
    ) THEN
        ALTER TABLE predictions ADD COLUMN is_imputed BOOLEAN DEFAULT FALSE;
        RAISE NOTICE '[Migration 002] Added column is_imputed.';
    END IF;
END $$;

COMMIT;
"""


def run_migrations():
    db_url = _normalise_db_url(os.getenv("DATABASE_URL"))
    if not db_url:
        print("[Migration Error] DATABASE_URL environment variable is required.")
        return False

    print("=" * 60)
    print("Running Multi-Cloud-AI Database Migrations")
    print("=" * 60)

    conn = psycopg2.connect(db_url)
    try:
        cur = conn.cursor()
        cur.execute(MIGRATION_SQL)
        conn.commit()
        for notice in conn.notices:
            print(notice.strip())
        print("[Migration Success] All migrations executed cleanly.")
        return True
    except Exception as err:
        conn.rollback()
        print(f"[Migration Failed] {err}")
        return False
    finally:
        conn.close()


if __name__ == "__main__":
    run_migrations()
