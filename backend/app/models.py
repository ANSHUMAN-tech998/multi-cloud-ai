
from sqlalchemy import (
    Column, Integer, BigInteger, String, Text, Boolean,
    Numeric, TIMESTAMP, ForeignKey, CheckConstraint, UniqueConstraint, JSON
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True)
    username = Column(String(50), nullable=False, unique=True)
    email = Column(String(255), nullable=False, unique=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="viewer")
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint("role IN ('admin', 'viewer')", name="users_role_check"),
    )


class CloudRegion(Base):
    __tablename__ = "cloud_regions"

    id = Column(Integer, primary_key=True)
    provider = Column(String(20), nullable=False)
    region_code = Column(String(50), nullable=False)
    display_name = Column(String(100), nullable=False)
    is_primary = Column(Boolean, nullable=False, default=False)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    instances = relationship("Instance", back_populates="region")

    __table_args__ = (
        UniqueConstraint("provider", "region_code", name="cloud_regions_provider_region_code_key"),
        CheckConstraint("provider IN ('aws', 'gcp', 'azure')", name="cloud_regions_provider_check"),
    )


class Instance(Base):
    __tablename__ = "instances"

    id = Column(Integer, primary_key=True)
    region_id = Column(Integer, ForeignKey("cloud_regions.id"), nullable=False)
    cloud_instance_id = Column(String(100), nullable=False)
    instance_type = Column(String(50))
    role = Column(String(20), nullable=False, default="primary")
    status = Column(String(20), nullable=False, default="running")
    launched_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    region = relationship("CloudRegion", back_populates="instances")
    metrics = relationship("Metric", back_populates="instance")
    predictions = relationship("Prediction", back_populates="instance")
    alerts = relationship("Alert", back_populates="instance")

    __table_args__ = (
        UniqueConstraint("region_id", "cloud_instance_id", name="instances_region_id_cloud_instance_id_key"),
        CheckConstraint("role IN ('primary', 'standby', 'target')", name="instances_role_check"),
        CheckConstraint("status IN ('running', 'stopped', 'terminated', 'provisioning')", name="instances_status_check"),
    )


class Metric(Base):
    __tablename__ = "metrics"

    id = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    instance_id = Column(Integer, ForeignKey("instances.id"), nullable=False)
    timestamp = Column("timestamp", TIMESTAMP(timezone=True), nullable=False)
    cpu_utilization = Column(Numeric(5, 2))
    memory_utilization = Column(Numeric(5, 2))
    disk_utilization = Column(Numeric(5, 2))
    network_in_mbps = Column(Numeric(10, 2))
    network_out_mbps = Column(Numeric(10, 2))
    latency_ms = Column(Numeric(8, 2))
    packet_loss_percent = Column(Numeric(5, 2))
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    instance = relationship("Instance", back_populates="metrics")


class Prediction(Base):
    __tablename__ = "predictions"

    id = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    instance_id = Column(Integer, ForeignKey("instances.id"), nullable=False)
    timestamp = Column("timestamp", TIMESTAMP(timezone=True), nullable=False)
    failure_probability = Column(Numeric(5, 2), nullable=False)
    risk_level = Column(String(20), nullable=False)
    model_version = Column(String(50))

    # Migration 002: Detail logging and intermediate anomaly score columns
    iso_anomaly_score = Column(Numeric(8, 4), nullable=True)
    knn_anomaly_score = Column(Numeric(10, 4), nullable=True)
    input_cpu = Column(Numeric(5, 2), nullable=True)
    input_memory = Column(Numeric(5, 2), nullable=True)
    input_latency = Column(Numeric(8, 2), nullable=True)
    input_packet_loss = Column(Numeric(5, 2), nullable=True)
    contributions = Column(JSON, nullable=True)
    is_imputed = Column(Boolean, nullable=True, default=False)

    # Shadow Mode Columns (Candidate v2 scored in parallel, UI and failover stay on v1)
    v2_risk_score = Column(Numeric(5, 2), nullable=True)
    model_version_shadow = Column(String(50), nullable=True)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    instance = relationship("Instance", back_populates="predictions")

    __table_args__ = (
        UniqueConstraint("instance_id", "timestamp", name="predictions_instance_id_timestamp_key"),
        CheckConstraint("failure_probability BETWEEN 0 AND 100", name="predictions_failure_probability_check"),
        CheckConstraint("risk_level IN ('low', 'medium', 'high', 'critical')", name="predictions_risk_level_check"),
    )


class MigrationEvent(Base):
    __tablename__ = "migration_events"

    id = Column(Integer, primary_key=True)
    source_instance_id = Column(Integer, ForeignKey("instances.id"), nullable=False)
    target_region_id = Column(Integer, ForeignKey("cloud_regions.id"))
    trigger_reason = Column(String(50), nullable=False)
    failure_probability_at_trigger = Column(Numeric(5, 2))
    status = Column(String(20), nullable=False, default="pending")
    started_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    completed_at = Column(TIMESTAMP(timezone=True))
    triggered_by_user_id = Column(Integer, ForeignKey("users.id"))

    steps = relationship("MigrationStep", back_populates="migration_event", cascade="all, delete-orphan")
    report = relationship("AIReport", back_populates="migration_event", uselist=False, cascade="all, delete-orphan")

    __table_args__ = (
        CheckConstraint(
            "trigger_reason IN ('failure_prediction', 'manual', 'cost_optimization')",
            name="migration_events_trigger_reason_check",
        ),
        CheckConstraint(
            "status IN ('pending', 'provisioning', 'validating', 'cutover', 'completed', 'failed', 'rolled_back')",
            name="migration_events_status_check",
        ),
    )


class MigrationStep(Base):
    __tablename__ = "migration_steps"

    id = Column(Integer, primary_key=True)
    migration_event_id = Column(Integer, ForeignKey("migration_events.id", ondelete="CASCADE"), nullable=False)
    step_name = Column(String(50), nullable=False)
    status = Column(String(20), nullable=False, default="pending")
    started_at = Column(TIMESTAMP(timezone=True))
    completed_at = Column(TIMESTAMP(timezone=True))
    details = Column(Text)

    migration_event = relationship("MigrationEvent", back_populates="steps")

    __table_args__ = (
        CheckConstraint(
            "step_name IN ('select_target', 'provision_infra', 'deploy_app', "
            "'verify_db_sync', 'promote_replica', 'recover_transactions', 'health_check', 'redirect_traffic')",
            name="migration_steps_step_name_check",
        ),
        CheckConstraint(
            "status IN ('pending', 'in_progress', 'success', 'failed')",
            name="migration_steps_status_check",
        ),
    )



class AIReport(Base):
    __tablename__ = "ai_reports"

    id = Column(Integer, primary_key=True)
    migration_event_id = Column(Integer, ForeignKey("migration_events.id", ondelete="CASCADE"), nullable=False)
    report_text = Column(Text, nullable=False)
    model_used = Column(String(50), nullable=False, default="llama3.1")
    generated_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    migration_event = relationship("MigrationEvent", back_populates="report")


class Alert(Base):
    __tablename__ = "alerts"

    id = Column(Integer, primary_key=True)
    instance_id = Column(Integer, ForeignKey("instances.id"), nullable=False)
    alert_type = Column(String(20), nullable=False)
    severity = Column(String(20), nullable=False, default="info")
    description = Column(Text, nullable=False)
    detected_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    resolved = Column(Boolean, nullable=False, default=False)
    resolved_at = Column(TIMESTAMP(timezone=True))

    instance = relationship("Instance", back_populates="alerts")

    __table_args__ = (
        CheckConstraint("alert_type IN ('cost', 'security', 'anomaly')", name="alerts_alert_type_check"),
        CheckConstraint("severity IN ('info', 'warning', 'critical')", name="alerts_severity_check"),
    )


class ApplicationRecord(Base):
    __tablename__ = "applications"

    id = Column(Integer, primary_key=True)
    application_number = Column(String(50), nullable=False, unique=True)
    applicant_name = Column(String(100), nullable=False)
    status = Column(String(30), nullable=False, default="PENDING")
    region = Column(String(50), nullable=False, default="ap-south-1")
    details = Column(Text, nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    transactions = relationship("TransactionJournal", back_populates="application", cascade="all, delete-orphan")

    __table_args__ = (
        CheckConstraint(
            "status IN ('PENDING', 'APPROVAL_STARTED', 'APPROVED', 'REJECTED')",
            name="applications_status_check",
        ),
    )


class TransactionJournal(Base):
    __tablename__ = "transaction_journal"

    id = Column(Integer, primary_key=True)
    transaction_id = Column(String(64), nullable=False, unique=True, index=True)
    application_id = Column(Integer, ForeignKey("applications.id", ondelete="CASCADE"), nullable=False)
    operation = Column(String(50), nullable=False)
    previous_status = Column(String(30), nullable=False)
    current_status = Column(String(30), nullable=False)
    transaction_status = Column(String(30), nullable=False, default="IN_PROGRESS")
    source_region = Column(String(50), nullable=False, default="ap-south-1")
    details = Column(Text, nullable=True)
    recovery_notes = Column(Text, nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    completed_at = Column(TIMESTAMP(timezone=True), nullable=True)

    application = relationship("ApplicationRecord", back_populates="transactions")

    __table_args__ = (
        CheckConstraint(
            "transaction_status IN ('IN_PROGRESS', 'COMMITTED', 'INTERRUPTED', 'ROLLED_BACK')",
            name="transaction_journal_status_check",
        ),
    )