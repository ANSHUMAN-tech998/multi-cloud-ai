"""
AI Failure Risk Scoring Pipeline Service.

Responsibilities:
1. Unified scoring ingestion for metrics -> XGBoost + PyOD ML Pipeline.
2. Identical NULL-imputation rule at training & inference:
   - latency_ms -> 0.0 (nominal network latency)
   - packet_loss_percent -> 0.0 (nominal network packet retention)
   - cpu_utilization / memory_utilization -> 0.0
3. Idempotent storage in predictions table (1 prediction per (instance_id, timestamp)).
4. State-change alert trigger: emits an Alert row whenever an instance's risk_level transitions.
5. Fallback poller for unscored historical metrics.
"""

import logging
import json
from datetime import datetime, timezone
from typing import Optional, Dict, Any, Union
from sqlalchemy.orm import Session
from sqlalchemy import desc, text

from app.models import Prediction, Alert, Metric
from app.ml.predictor import predict_failure

logger = logging.getLogger("app.scoring")
MODEL_VERSION = "xgb_ensemble_v1"


def impute_metrics_dict(raw_metrics: Dict[str, Any]) -> Dict[str, float]:
    """
    Standardizes feature names and imputes missing/NULL values to 0.0.
    Ensures 100% feature consistency with the model training specification:
    - cpu_utilization (or cpu_percent) -> float or 0.0
    - memory_utilization (or memory_percent) -> float or 0.0
    - disk_utilization -> float or 0.0
    - latency_ms -> float or 0.0
    - packet_loss_percent -> float or 0.0
    """
    cpu = raw_metrics.get("cpu_utilization")
    if cpu is None:
        cpu = raw_metrics.get("cpu_percent")

    mem = raw_metrics.get("memory_utilization")
    if mem is None:
        mem = raw_metrics.get("memory_percent")

    disk = raw_metrics.get("disk_utilization")
    lat = raw_metrics.get("latency_ms")
    pkt = raw_metrics.get("packet_loss_percent")

    return {
        "cpu_utilization": float(cpu) if cpu is not None else 0.0,
        "memory_utilization": float(mem) if mem is not None else 0.0,
        "disk_utilization": float(disk) if disk is not None else 0.0,
        "latency_ms": float(lat) if lat is not None else 0.0,
        "packet_loss_percent": float(pkt) if pkt is not None else 0.0,
    }


def score_instance(
    instance_id: int,
    metrics_data: Union[Dict[str, Any], Metric],
    db: Optional[Session] = None,
    timestamp: Optional[datetime] = None,
    commit: bool = True,
    allow_imputation: bool = False
) -> Dict[str, Any]:
    """
    Calculates AI Failure Risk score for an instance and stores it idempotently.
    If required metrics are missing and allow_imputation is False: skips scoring and logs a warning.
    If allow_imputation is True (e.g. backfilled rows): scores for display but suppresses alerts.
    """
    if isinstance(metrics_data, Metric):
        ts = metrics_data.timestamp
        raw_dict = {
            "cpu_utilization": metrics_data.cpu_utilization,
            "memory_utilization": metrics_data.memory_utilization,
            "disk_utilization": metrics_data.disk_utilization,
            "latency_ms": metrics_data.latency_ms,
            "packet_loss_percent": metrics_data.packet_loss_percent,
        }
    else:
        raw_dict = metrics_data
        ts = timestamp or raw_dict.get("timestamp") or datetime.now(timezone.utc)

    # Check for missing required metrics
    missing_fields = []
    if raw_dict.get("cpu_utilization") is None and raw_dict.get("cpu_percent") is None:
        missing_fields.append("cpu_utilization")
    if raw_dict.get("memory_utilization") is None and raw_dict.get("memory_percent") is None:
        missing_fields.append("memory_utilization")
    if raw_dict.get("latency_ms") is None:
        missing_fields.append("latency_ms")
    if raw_dict.get("packet_loss_percent") is None and raw_dict.get("packet_loss") is None:
        missing_fields.append("packet_loss_percent")

    is_imputed = bool(missing_fields)
    if is_imputed and not allow_imputation:
        logger.warning(f"Instance {instance_id} at {ts} is missing required metric(s): {missing_fields}. Scoring skipped.")
        return {
            "status": "skipped",
            "reason": f"Missing required telemetry metric(s): {', '.join(missing_fields)}",
            "prediction": None
        }

    cleaned_metrics = impute_metrics_dict(raw_dict)
    try:
        pred_res = predict_failure(cleaned_metrics, allow_imputation=allow_imputation)
    except ValueError as err:
        logger.warning(f"Prediction skipped for instance {instance_id} at {ts}: {err}")
        return {
            "status": "skipped",
            "reason": str(err),
            "prediction": None
        }

    # 1. Fetch previous prediction to detect risk level transition
    prev_pred = (
        db.query(Prediction)
        .filter(Prediction.instance_id == instance_id, Prediction.timestamp < ts)
        .order_by(desc(Prediction.timestamp))
        .first()
    )
    prev_risk_level = prev_pred.risk_level if prev_pred else None
    current_risk_level = pred_res["risk_level"]

    # 2. Idempotent Upsert in predictions table
    existing_pred = (
        db.query(Prediction)
        .filter(Prediction.instance_id == instance_id, Prediction.timestamp == ts)
        .first()
    )

    # Shadow scoring (Candidate v2 evaluated in parallel, does not alter v1 risk or alerts)
    v2_score = None
    v2_version = None
    try:
        from ml.retrain.shadow import predict_shadow_row
        shadow_out = predict_shadow_row(cleaned_metrics, version="v2")
        v2_score = shadow_out.get("v2_risk_score")
        v2_version = shadow_out.get("model_version_shadow")
    except Exception:
        pass

    if existing_pred:
        existing_pred.failure_probability = pred_res["failure_probability"]
        existing_pred.risk_level = current_risk_level
        existing_pred.model_version = MODEL_VERSION
        existing_pred.iso_anomaly_score = pred_res.get("iso_anomaly_score")
        existing_pred.knn_anomaly_score = pred_res.get("knn_anomaly_score")
        existing_pred.input_cpu = pred_res.get("input_cpu")
        existing_pred.input_memory = pred_res.get("input_memory")
        existing_pred.input_latency = pred_res.get("input_latency")
        existing_pred.input_packet_loss = pred_res.get("input_packet_loss")
        existing_pred.contributions = pred_res.get("contributions")
        existing_pred.is_imputed = is_imputed
        existing_pred.v2_risk_score = v2_score
        existing_pred.model_version_shadow = v2_version
        pred_record = existing_pred
    else:
        pred_record = Prediction(
            instance_id=instance_id,
            timestamp=ts,
            failure_probability=pred_res["failure_probability"],
            risk_level=current_risk_level,
            model_version=MODEL_VERSION,
            iso_anomaly_score=pred_res.get("iso_anomaly_score"),
            knn_anomaly_score=pred_res.get("knn_anomaly_score"),
            input_cpu=pred_res.get("input_cpu"),
            input_memory=pred_res.get("input_memory"),
            input_latency=pred_res.get("input_latency"),
            input_packet_loss=pred_res.get("input_packet_loss"),
            contributions=pred_res.get("contributions"),
            is_imputed=is_imputed,
            v2_risk_score=v2_score,
            model_version_shadow=v2_version,
        )
        db.add(pred_record)

    # 3. Create Alert if risk level changed or escalated (only for non-imputed live readings)
    alert_created = False
    if not is_imputed and prev_risk_level != current_risk_level and current_risk_level in ("high", "critical", "medium"):
        severity = "critical" if current_risk_level == "critical" else ("warning" if current_risk_level == "high" else "info")
        alert_desc = (
            f"AI Risk Level transitioned to {current_risk_level.upper()} "
            f"(Failure Probability: {pred_res['failure_probability']:.2f}%). "
            f"Signals: IF_score={pred_res['iso_anomaly_score']}, KNN_score={pred_res['knn_anomaly_score']}, "
            f"CPU={cleaned_metrics['cpu_utilization']}%, Latency={cleaned_metrics['latency_ms']}ms, "
            f"PacketLoss={cleaned_metrics['packet_loss_percent']}%"
        )
        alert = Alert(
            instance_id=instance_id,
            alert_type="anomaly",
            severity=severity,
            description=alert_desc,
            detected_at=ts,
            resolved=False
        )
        db.add(alert)
        alert_created = True

    if commit:
        db.commit()
        db.refresh(pred_record)

    return {
        "prediction": pred_record,
        "failure_probability": pred_res["failure_probability"],
        "risk_level": current_risk_level,
        "previous_risk_level": prev_risk_level,
        "iso_anomaly_score": pred_res["iso_anomaly_score"],
        "knn_anomaly_score": pred_res["knn_anomaly_score"],
        "alert_created": alert_created,
        "timestamp": ts,
    }


def score_instance_psycopg2(
    cur,
    instance_id: int,
    ts: datetime,
    raw_dict: Dict[str, Any]
) -> Dict[str, Any]:
    """
    Lightweight scoring hook for raw psycopg2 cursor in aws_metrics.py.
    """
    missing_fields = []
    if raw_dict.get("cpu_utilization") is None and raw_dict.get("cpu") is None:
        missing_fields.append("cpu_utilization")
    if raw_dict.get("memory_utilization") is None and raw_dict.get("memory") is None:
        missing_fields.append("memory_utilization")
    if raw_dict.get("latency_ms") is None:
        missing_fields.append("latency_ms")
    if raw_dict.get("packet_loss_percent") is None and raw_dict.get("packet_loss") is None:
        missing_fields.append("packet_loss_percent")

    is_imputed = bool(missing_fields)
    cleaned_metrics = impute_metrics_dict(raw_dict)
    pred_res = predict_failure(cleaned_metrics, allow_imputation=True)
    current_risk_level = pred_res["risk_level"]

    # Check previous prediction
    cur.execute(
        """
        SELECT risk_level FROM predictions
        WHERE instance_id = %s AND "timestamp" < %s
        ORDER BY "timestamp" DESC LIMIT 1;
        """,
        (instance_id, ts)
    )
    prev_row = cur.fetchone()
    prev_risk_level = prev_row[0] if prev_row else None

    # Encode contributions JSON if present
    contrib_json = json.dumps(pred_res.get("contributions")) if pred_res.get("contributions") is not None else None

    # Idempotent insert/update: Check if record exists for this (instance_id, timestamp)
    cur.execute(
        """
        SELECT id FROM predictions
        WHERE instance_id = %s AND "timestamp" = %s
        ORDER BY id DESC LIMIT 1;
        """,
        (instance_id, ts)
    )
    existing_pred_row = cur.fetchone()

    if existing_pred_row:
        pred_id = existing_pred_row[0]
        cur.execute(
            """
            UPDATE predictions SET
                failure_probability = %s,
                risk_level = %s,
                model_version = %s,
                iso_anomaly_score = %s,
                knn_anomaly_score = %s,
                input_cpu = %s,
                input_memory = %s,
                input_latency = %s,
                input_packet_loss = %s,
                contributions = %s,
                is_imputed = %s
            WHERE id = %s;
            """,
            (
                pred_res["failure_probability"],
                current_risk_level,
                MODEL_VERSION,
                pred_res.get("iso_anomaly_score"),
                pred_res.get("knn_anomaly_score"),
                pred_res.get("input_cpu"),
                pred_res.get("input_memory"),
                pred_res.get("input_latency"),
                pred_res.get("input_packet_loss"),
                contrib_json,
                is_imputed,
                pred_id
            )
        )
    else:
        cur.execute(
            """
            INSERT INTO predictions (
                instance_id, "timestamp", failure_probability, risk_level, model_version,
                iso_anomaly_score, knn_anomaly_score, input_cpu, input_memory,
                input_latency, input_packet_loss, contributions, is_imputed
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s);
            """,
            (
                instance_id,
                ts,
                pred_res["failure_probability"],
                current_risk_level,
                MODEL_VERSION,
                pred_res.get("iso_anomaly_score"),
                pred_res.get("knn_anomaly_score"),
                pred_res.get("input_cpu"),
                pred_res.get("input_memory"),
                pred_res.get("input_latency"),
                pred_res.get("input_packet_loss"),
                contrib_json,
                is_imputed
            )
        )

    # State transition alert
    if prev_risk_level != current_risk_level and current_risk_level in ("high", "critical", "medium"):
        severity = "critical" if current_risk_level == "critical" else ("warning" if current_risk_level == "high" else "info")
        alert_desc = (
            f"AI Risk Level transitioned to {current_risk_level.upper()} "
            f"(Failure Probability: {pred_res['failure_probability']:.2f}%). "
            f"Signals: IF_score={pred_res['iso_anomaly_score']}, KNN_score={pred_res['knn_anomaly_score']}, "
            f"CPU={cleaned_metrics['cpu_utilization']}%, Latency={cleaned_metrics['latency_ms']}ms, "
            f"PacketLoss={cleaned_metrics['packet_loss_percent']}%"
        )
        cur.execute(
            """
            INSERT INTO alerts (instance_id, alert_type, severity, description, detected_at, resolved)
            VALUES (%s, 'anomaly', %s, %s, %s, false);
            """,
            (instance_id, severity, alert_desc, ts)
        )

    return {
        "failure_probability": pred_res["failure_probability"],
        "risk_level": current_risk_level,
        "iso_anomaly_score": pred_res["iso_anomaly_score"],
        "knn_anomaly_score": pred_res["knn_anomaly_score"],
        "contributions": pred_res.get("contributions"),
    }


def score_unscored_metrics(db: Session, instance_id: Optional[int] = None, limit: int = 100) -> int:
    """
    Fallback poller: finds metric rows lacking predictions and scores them.
    """
    query = (
        db.query(Metric)
        .outerjoin(
            Prediction,
            (Metric.instance_id == Prediction.instance_id) & (Metric.timestamp == Prediction.timestamp)
        )
        .filter(Prediction.id == None)
    )
    if instance_id is not None:
        query = query.filter(Metric.instance_id == instance_id)

    unscored_metrics = query.order_by(Metric.timestamp.asc()).limit(limit).all()
    scored_count = 0
    for metric in unscored_metrics:
        score_instance(
            instance_id=metric.instance_id,
            metrics_data=metric,
            db=db,
            commit=False
        )
        scored_count += 1

    if scored_count > 0:
        db.commit()

    return scored_count
