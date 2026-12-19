-- =====================================================================
-- Migration 002: Add Detail Logging & Anomaly Columns to Predictions
-- =====================================================================

BEGIN;

DO $$
BEGIN
    -- 1. Add iso_anomaly_score column (Isolation Forest -score_samples)
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'predictions' AND column_name = 'iso_anomaly_score'
    ) THEN
        ALTER TABLE predictions ADD COLUMN iso_anomaly_score NUMERIC(8, 4);
        RAISE NOTICE '[Migration 002] Added column iso_anomaly_score.';
    END IF;

    -- 2. Add knn_anomaly_score column (KNN decision_function distance)
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'predictions' AND column_name = 'knn_anomaly_score'
    ) THEN
        ALTER TABLE predictions ADD COLUMN knn_anomaly_score NUMERIC(10, 4);
        RAISE NOTICE '[Migration 002] Added column knn_anomaly_score.';
    END IF;

    -- 3. Add input feature columns at inference time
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

    -- 4. Add contributions column (JSON / JSONB for XGBoost pred_contribs SHAP values)
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'predictions' AND column_name = 'contributions'
    ) THEN
        ALTER TABLE predictions ADD COLUMN contributions JSONB;
        RAISE NOTICE '[Migration 002] Added column contributions.';
    END IF;

    -- 5. Add is_imputed boolean flag
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'predictions' AND column_name = 'is_imputed'
    ) THEN
        ALTER TABLE predictions ADD COLUMN is_imputed BOOLEAN DEFAULT FALSE;
        RAISE NOTICE '[Migration 002] Added column is_imputed.';
    END IF;

END $$;

COMMIT;
