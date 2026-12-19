def db_row_to_model_input(db_row: dict) -> dict:
    """
    Translates a metrics table row (schema column names) into the
    feature names failure_predictor.py expects.
    """
    return {
        'cpu_percent': db_row['cpu_utilization'],
        'memory_percent': db_row['memory_utilization'],
        'latency_ms': db_row['latency_ms'],
        'packet_loss_percent': db_row.get('packet_loss_percent', 0.0)  # placeholder until schema updated
    }
def build_instance_id_map(instances_table_rows: list) -> dict:
    """
    instances_table_rows: rows from the instances table, each with
    'id' (int) and 'cloud_instance_id' (str, e.g. 'i-0abc123def456').
    Your synthetic machine_id (vm-000) won't match cloud_instance_id format
    directly -- this just documents that the mapping is 1:1 by whichever
    ID scheme is live at runtime, not something to hardcode.
    """
    return {row['cloud_instance_id']: row['id'] for row in instances_table_rows}
import pandas as pd

def normalize_timestamp(ts):
    """
    Schema uses TIMESTAMPTZ (timezone-aware). Your synthetic data is naive.
    This forces consistency to UTC regardless of input.
    """
    ts = pd.Timestamp(ts)
    if ts.tzinfo is None:
        ts = ts.tz_localize('UTC')
    else:
        ts = ts.tz_convert('UTC')
    return ts
def risk_score_to_level(risk_score: float) -> str:
    if risk_score < 0.25:
        return 'low'
    elif risk_score < 0.41:
        return 'medium'
    elif risk_score < 0.70:
        return 'high'
    else:
        return 'critical'

def predict_failure_risk_for_db(cpu_percent, memory_percent, latency_ms, packet_loss_percent) -> dict:
    """
    Wraps predict_failure_risk() with schema-ready output:
    failure_probability scaled 0-100, risk_level categorical.
    """
    result = predict_failure_risk(cpu_percent, memory_percent, latency_ms, packet_loss_percent)
    return {
        'failure_probability': round(result['risk_score'] * 100, 2),
        'risk_level': risk_score_to_level(result['risk_score']),
        'migrate_recommended': result['migrate_recommended']
    }
