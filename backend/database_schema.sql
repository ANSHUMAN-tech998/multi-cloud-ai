-- =====================================================================
-- AI-Powered Multi-Cloud Management and Optimization System
-- PostgreSQL Database Schema
-- =====================================================================
-- Owner: Arin Sutariya (Backend / Database) + Anshuman Tiwari (Infra data feed)
-- Notes:
--   - Designed for Phase 1 (single-cloud, multi-region) and extensible to
--     Phase 2 (cross-cloud) without structural changes — "provider" is a
--     first-class column throughout, not hardcoded to AWS.
--   - Use TIMESTAMPTZ everywhere so cross-region timestamps compare correctly.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. USERS — dashboard access control
-- ---------------------------------------------------------------------
CREATE TABLE users (
    id              SERIAL PRIMARY KEY,
    username        VARCHAR(50)  NOT NULL UNIQUE,
    email           VARCHAR(255) NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    role            VARCHAR(20)  NOT NULL DEFAULT 'viewer'
                    CHECK (role IN ('admin', 'viewer')),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 2. CLOUD_REGIONS — every region/provider combo the system can target
-- ---------------------------------------------------------------------
CREATE TABLE cloud_regions (
    id              SERIAL PRIMARY KEY,
    provider        VARCHAR(20)  NOT NULL CHECK (provider IN ('aws', 'gcp', 'azure')),
    region_code     VARCHAR(50)  NOT NULL,           -- e.g. 'ap-south-1', 'asia-south1'
    display_name    VARCHAR(100) NOT NULL,           -- e.g. 'Mumbai'
    is_primary      BOOLEAN      NOT NULL DEFAULT false,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    UNIQUE (provider, region_code)
);

-- ---------------------------------------------------------------------
-- 3. INSTANCES — compute resources being monitored
-- ---------------------------------------------------------------------
CREATE TABLE instances (
    id              SERIAL PRIMARY KEY,
    region_id       INTEGER      NOT NULL REFERENCES cloud_regions(id),
    cloud_instance_id VARCHAR(100) NOT NULL,         -- e.g. 'i-0abc123def456'
    instance_type   VARCHAR(50),                     -- e.g. 't3.micro'
    role            VARCHAR(20)  NOT NULL DEFAULT 'primary'
                    CHECK (role IN ('primary', 'standby', 'target')),
    status          VARCHAR(20)  NOT NULL DEFAULT 'running'
                    CHECK (status IN ('running', 'stopped', 'terminated', 'provisioning')),
    launched_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    UNIQUE (region_id, cloud_instance_id)
);

-- ---------------------------------------------------------------------
-- 4. METRICS — time-series monitoring data (high write volume)
-- ---------------------------------------------------------------------
CREATE TABLE metrics (
    id                  BIGSERIAL PRIMARY KEY,
    instance_id         INTEGER     NOT NULL REFERENCES instances(id),
    "timestamp"         TIMESTAMPTZ NOT NULL,
    cpu_utilization     NUMERIC(5,2),                -- percentage, e.g. 96.40
    memory_utilization  NUMERIC(5,2),
    disk_utilization    NUMERIC(5,2),
    network_in_mbps     NUMERIC(10,2),
    network_out_mbps    NUMERIC(10,2),
    latency_ms          NUMERIC(8,2),
    packet_loss_percent NUMERIC(5,2),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Metrics are queried heavily by instance + time range — index both.
CREATE INDEX idx_metrics_instance_time ON metrics (instance_id, "timestamp" DESC);

-- ---------------------------------------------------------------------
-- 5. PREDICTIONS — AI Decision Engine output
-- ---------------------------------------------------------------------
CREATE TABLE predictions (
    id                  BIGSERIAL PRIMARY KEY,
    instance_id         INTEGER     NOT NULL REFERENCES instances(id),
    "timestamp"         TIMESTAMPTZ NOT NULL,
    failure_probability NUMERIC(5,2) NOT NULL CHECK (failure_probability BETWEEN 0 AND 100),
    risk_level          VARCHAR(20)  NOT NULL
                        CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
    model_version       VARCHAR(50),                 -- e.g. 'rf-v1.2'
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    UNIQUE (instance_id, "timestamp")
);

CREATE INDEX idx_predictions_instance_time ON predictions (instance_id, "timestamp" DESC);

-- ---------------------------------------------------------------------
-- 6. MIGRATION_EVENTS — the core audit trail of every migration
-- ---------------------------------------------------------------------
CREATE TABLE migration_events (
    id                      SERIAL PRIMARY KEY,
    source_instance_id      INTEGER     NOT NULL REFERENCES instances(id),
    target_region_id        INTEGER     REFERENCES cloud_regions(id),    -- NULL until selected
    trigger_reason          VARCHAR(50) NOT NULL
                            CHECK (trigger_reason IN ('failure_prediction', 'manual', 'cost_optimization')),
    failure_probability_at_trigger NUMERIC(5,2),
    status                  VARCHAR(20) NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending', 'provisioning', 'validating',
                                               'cutover', 'completed', 'failed', 'rolled_back')),
    started_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at            TIMESTAMPTZ,
    triggered_by_user_id    INTEGER     REFERENCES users(id)             -- NULL if AI-triggered
);

CREATE INDEX idx_migration_events_status ON migration_events (status);

-- ---------------------------------------------------------------------
-- 7. MIGRATION_STEPS — granular step log within a migration
--    (maps directly to the pipeline stages in the system flow diagram)
-- ---------------------------------------------------------------------
CREATE TABLE migration_steps (
    id                  SERIAL PRIMARY KEY,
    migration_event_id  INTEGER     NOT NULL REFERENCES migration_events(id) ON DELETE CASCADE,
    step_name           VARCHAR(50) NOT NULL
                        CHECK (step_name IN ('select_target', 'provision_infra', 'deploy_app',
                                              'verify_db_sync', 'promote_replica', 'recover_transactions', 'health_check', 'redirect_traffic')),
    status               VARCHAR(20) NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'in_progress', 'success', 'failed')),
    started_at           TIMESTAMPTZ,
    completed_at         TIMESTAMPTZ,
    details               TEXT                        -- free-text log / error message
);


CREATE INDEX idx_migration_steps_event ON migration_steps (migration_event_id);

-- ---------------------------------------------------------------------
-- 8. AI_REPORTS — LLM-generated plain-language explanations
-- ---------------------------------------------------------------------
CREATE TABLE ai_reports (
    id                  SERIAL PRIMARY KEY,
    migration_event_id  INTEGER     NOT NULL REFERENCES migration_events(id) ON DELETE CASCADE,
    report_text          TEXT        NOT NULL,
    model_used            VARCHAR(50) NOT NULL DEFAULT 'llama3.1',
    generated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 9. ALERTS — cost / security / anomaly advisories (non-migration)
-- ---------------------------------------------------------------------
CREATE TABLE alerts (
    id              SERIAL PRIMARY KEY,
    instance_id     INTEGER     NOT NULL REFERENCES instances(id),
    alert_type      VARCHAR(20) NOT NULL CHECK (alert_type IN ('cost', 'security', 'anomaly')),
    severity        VARCHAR(20) NOT NULL DEFAULT 'info'
                    CHECK (severity IN ('info', 'warning', 'critical')),
    description     TEXT        NOT NULL,
    detected_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved        BOOLEAN     NOT NULL DEFAULT false,
    resolved_at     TIMESTAMPTZ
);

CREATE INDEX idx_alerts_unresolved ON alerts (instance_id) WHERE resolved = false;

-- ---------------------------------------------------------------------
-- 10. APPLICATIONS — business records (e.g. loan/vendor approvals)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS applications (
    id                  SERIAL PRIMARY KEY,
    application_number  VARCHAR(50)  NOT NULL UNIQUE,
    applicant_name      VARCHAR(100) NOT NULL,
    status              VARCHAR(30)  NOT NULL DEFAULT 'PENDING'
                        CHECK (status IN ('PENDING', 'APPROVAL_STARTED', 'APPROVED', 'REJECTED')),
    region              VARCHAR(50)  NOT NULL DEFAULT 'ap-south-1',
    details             TEXT,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_applications_status ON applications (status);

-- ---------------------------------------------------------------------
-- 11. TRANSACTION_JOURNAL — cross-region transaction recovery log
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS transaction_journal (
    id                  SERIAL PRIMARY KEY,
    transaction_id      VARCHAR(64)  NOT NULL UNIQUE,
    application_id      INTEGER      NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    operation           VARCHAR(50)  NOT NULL,
    previous_status     VARCHAR(30)  NOT NULL,
    current_status      VARCHAR(30)  NOT NULL,
    transaction_status  VARCHAR(30)  NOT NULL DEFAULT 'IN_PROGRESS'
                        CHECK (transaction_status IN ('IN_PROGRESS', 'COMMITTED', 'INTERRUPTED', 'ROLLED_BACK')),
    source_region       VARCHAR(50)  NOT NULL DEFAULT 'ap-south-1',
    details             TEXT,
    recovery_notes      TEXT,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    completed_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_transaction_journal_status ON transaction_journal (transaction_status);
CREATE INDEX IF NOT EXISTS idx_transaction_journal_app ON transaction_journal (application_id);

-- =====================================================================
-- RELATIONSHIP SUMMARY
-- =====================================================================
-- cloud_regions       1───∞ instances
-- instances           1───∞ metrics
-- instances           1───∞ predictions
-- instances           1───∞ migration_events   (as source)
-- cloud_regions       1───∞ migration_events   (as target)
-- migration_events    1───∞ migration_steps
-- migration_events    1───1 ai_reports        (one report per migration)
-- instances           1───∞ alerts
-- users               1───∞ migration_events   (only if manually triggered)
-- applications        1───∞ transaction_journal
-- =====================================================================

