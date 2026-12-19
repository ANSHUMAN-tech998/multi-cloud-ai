
from pydantic import BaseModel, ConfigDict
from datetime import datetime
from typing import Optional, List, Dict, Any


class MetricOut(BaseModel):
    id: int
    instance_id: int
    timestamp: datetime
    cpu_utilization: Optional[float] = None
    memory_utilization: Optional[float] = None
    disk_utilization: Optional[float] = None
    network_in_mbps: Optional[float] = None
    network_out_mbps: Optional[float] = None
    latency_ms: Optional[float] = None
    packet_loss_percent: Optional[float] = None
    is_spike: Optional[bool] = False

    model_config = ConfigDict(from_attributes=True)


class PredictionOut(BaseModel):
    id: int
    instance_id: int
    timestamp: datetime
    failure_probability: float
    risk_level: str
    model_version: Optional[str] = None
    iso_anomaly_score: Optional[float] = None
    knn_anomaly_score: Optional[float] = None
    input_cpu: Optional[float] = None
    input_memory: Optional[float] = None
    input_latency: Optional[float] = None
    input_packet_loss: Optional[float] = None
    contributions: Optional[Dict[str, float]] = None
    is_imputed: Optional[bool] = False
    v2_risk_score: Optional[float] = None
    model_version_shadow: Optional[str] = None
    v2_iso_score: Optional[float] = None
    v2_knn_score: Optional[float] = None

    model_config = ConfigDict(from_attributes=True)


class PredictionDetailOut(BaseModel):
    id: Optional[int] = None
    instance_id: int
    timestamp: datetime
    failure_probability: float
    risk_level: str
    model_version: Optional[str] = "xgb_ensemble_v1"
    iso_anomaly_score: Optional[float] = None
    knn_anomaly_score: Optional[float] = None
    input_cpu: Optional[float] = None
    input_memory: Optional[float] = None
    input_latency: Optional[float] = None
    input_packet_loss: Optional[float] = None
    contributions: Optional[Dict[str, float]] = None
    is_imputed: Optional[bool] = False
    v2_risk_score: Optional[float] = None
    model_version_shadow: Optional[str] = None
    v2_iso_score: Optional[float] = None
    v2_knn_score: Optional[float] = None

    # Aliases for backward compatibility
    cpu_utilization: Optional[float] = None
    memory_utilization: Optional[float] = None
    disk_utilization: Optional[float] = None
    latency_ms: Optional[float] = None
    packet_loss_percent: Optional[float] = None

    model_config = ConfigDict(from_attributes=True)


class MigrationEventOut(BaseModel):
    id: int
    source_instance_id: int
    target_region_id: Optional[int] = None
    trigger_reason: str
    failure_probability_at_trigger: Optional[float] = None
    status: str
    started_at: datetime
    completed_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class AlertOut(BaseModel):
    id: int
    instance_id: int
    alert_type: str
    severity: str
    description: str
    detected_at: datetime
    resolved: bool
    resolved_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


# =====================================================================
# TRANSACTION RECOVERY & APPLICATION SCHEMAS
# =====================================================================

class ApplicationCreate(BaseModel):
    applicant_name: str
    application_number: Optional[str] = None
    region: Optional[str] = "ap-south-1"
    details: Optional[str] = None


class ApplicationOut(BaseModel):
    id: int
    application_number: str
    applicant_name: str
    status: str
    region: str
    details: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TransactionJournalOut(BaseModel):
    id: int
    transaction_id: str
    application_id: int
    operation: str
    previous_status: str
    current_status: str
    transaction_status: str
    source_region: str
    details: Optional[str] = None
    recovery_notes: Optional[str] = None
    created_at: datetime
    completed_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)



class TransactionStartRequest(BaseModel):
    application_id: Optional[int] = 1
    applicant_name: Optional[str] = "ABC Pvt Ltd"
    operation: str = "APPROVE_APPLICATION"
    source_region: str = "ap-south-1"
    details: Optional[str] = None



class TransactionCompleteRequest(BaseModel):
    transaction_id: str
    final_status: str = "APPROVED"
    details: Optional[str] = None


class TransactionInterruptRequest(BaseModel):
    transaction_id: str
    reason: Optional[str] = "Simulated regional interruption/EC2 crash"


class TransactionRollbackRequest(BaseModel):
    transaction_id: str
    reason: Optional[str] = "Compensating rollback applied"


class TransactionRecoveryRunRequest(BaseModel):
    source_region: Optional[str] = None


class TransactionRecoveryRunResponse(BaseModel):
    status: str
    recovered_count: int
    recovered_transactions: list[TransactionJournalOut] = []
    message: str
    timestamp: datetime


class SimulateFailureRequest(BaseModel):
    application_id: Optional[int] = None
    applicant_name: Optional[str] = "ABC Pvt Ltd"
    source_region: Optional[str] = "ap-south-1"