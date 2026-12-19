-- =====================================================================
-- Migration 001: Safe RDS Deduplication & Unique Constraint
-- =====================================================================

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
END $$;

COMMIT;
