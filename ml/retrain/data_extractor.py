"""
Step 1: Healthy Live Data Extractor and Incident Filtering Engine.
==================================================================
Pulls recent telemetry, filters strictly for real probe measurements,
and executes incident proximity + robust statistical exclusion rules.
"""

import os
import psycopg2
import sqlite3
import numpy as np
import pandas as pd
from datetime import datetime, timezone, timedelta
from typing import Dict, Any, Tuple, Optional, List

from ml.retrain.config import (
    PROJECT_ROOT,
    DEFAULT_EXTRACTION_DAYS,
    DEFAULT_MIN_CLEAN_ROWS,
    INCIDENT_EXCLUSION_MINUTES,
    INCIDENT_V1_RISK_THRESHOLD,
    MAD_THRESHOLD_MULTIPLIER,
    MIN_MAD_EPSILON,
    BASE_FEATURES,
)


class InsufficientCleanDataError(ValueError):
    """Raised when the number of clean rows is below the safety threshold."""
    pass


def get_db_connection():
    """Connects to the database using backend/.env or falls back to local.db."""
    env_file = os.path.join(PROJECT_ROOT, "backend", ".env")
    db_url = None
    if os.path.exists(env_file):
        with open(env_file, "r") as f:
            for line in f:
                if line.startswith("DATABASE_URL="):
                    db_url = line.strip().split("=", 1)[1]
                    break

    if db_url and "postgresql://" in db_url:
        # Strip SQLAlchemy driver prefix if present
        clean_url = db_url.replace("postgresql+psycopg2://", "postgresql://")
        try:
            conn = psycopg2.connect(clean_url, connect_timeout=25)
            return conn, "postgresql"
        except Exception as e:
            print(f"[Warning] PostgreSQL connection failed ({e}). Falling back to SQLite.")

    # SQLite fallback
    sqlite_path = os.path.join(PROJECT_ROOT, "local.db")
    conn = sqlite3.connect(sqlite_path)
    return conn, "sqlite"


def fetch_raw_telemetry(conn, db_type: str, days: int) -> pd.DataFrame:
    """Pulls recent rows from metrics table."""
    if db_type == "postgresql":
        query = f"""
        SELECT 
            m.id,
            m.instance_id,
            m.timestamp,
            m.cpu_utilization AS cpu_percent,
            m.memory_utilization AS memory_percent,
            m.latency_ms,
            m.packet_loss_percent
        FROM metrics m
        WHERE m.timestamp >= NOW() - INTERVAL '{days} days'
        ORDER BY m.timestamp ASC;
        """
    else:
        # SQLite
        cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
        query = f"""
        SELECT 
            m.id,
            m.instance_id,
            m.timestamp,
            m.cpu_utilization AS cpu_percent,
            m.memory_utilization AS memory_percent,
            m.latency_ms,
            m.packet_loss_percent
        FROM metrics m
        WHERE m.timestamp >= '{cutoff}'
        ORDER BY m.timestamp ASC;
        """
    return pd.read_sql_query(query, conn)


def fetch_incident_timestamps(conn, db_type: str, days: int) -> Dict[str, List[datetime]]:
    """
    Pulls incident timestamps to exclude nearby metrics:
    1. v1 predictions with risk score >= 50
    2. Alerts
    3. Latency probe failures (NULL or zero-timeout latency)
    """
    incidents = {
        "v1_risk_ge_50": [],
        "alerts": [],
        "latency_probe_failures": [],
    }

    try:
        if db_type == "postgresql":
            pred_q = f"""
            SELECT "timestamp" FROM predictions
            WHERE "timestamp" >= NOW() - INTERVAL '{days} days'
              AND (failure_probability >= {INCIDENT_V1_RISK_THRESHOLD} OR risk_level IN ('high', 'critical'));
            """
            alert_q = f"""
            SELECT detected_at FROM alerts
            WHERE detected_at >= NOW() - INTERVAL '{days} days';
            """
            probe_fail_q = f"""
            SELECT "timestamp" FROM metrics
            WHERE "timestamp" >= NOW() - INTERVAL '{days} days'
              AND latency_ms IS NULL;
            """
        else:
            cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
            pred_q = f"""
            SELECT "timestamp" FROM predictions
            WHERE "timestamp" >= '{cutoff}'
              AND (failure_probability >= {INCIDENT_V1_RISK_THRESHOLD} OR risk_level IN ('high', 'critical'));
            """
            alert_q = f"""
            SELECT detected_at FROM alerts
            WHERE detected_at >= '{cutoff}';
            """
            probe_fail_q = f"""
            SELECT "timestamp" FROM metrics
            WHERE "timestamp" >= '{cutoff}'
              AND latency_ms IS NULL;
            """

        df_p = pd.read_sql_query(pred_q, conn)
        df_a = pd.read_sql_query(alert_q, conn)
        df_f = pd.read_sql_query(probe_fail_q, conn)

        incidents["v1_risk_ge_50"] = pd.to_datetime(df_p["timestamp"], utc=True).dropna().tolist() if not df_p.empty else []
        incidents["alerts"] = pd.to_datetime(df_a["detected_at"], utc=True).dropna().tolist() if not df_a.empty else []
        incidents["latency_probe_failures"] = pd.to_datetime(df_f["timestamp"], utc=True).dropna().tolist() if not df_f.empty else []

    except Exception as e:
        print(f"[Notice] Incident table query notice: {e}")

    return incidents


def compute_robust_bounds(df: pd.DataFrame) -> Dict[str, Dict[str, float]]:
    """
    Calculates median and MAD (Median Absolute Deviation) per feature,
    returning [median - 6*MAD, median + 6*MAD].
    """
    bounds = {}
    for col in BASE_FEATURES:
        series = df[col].astype(float).dropna()
        median = float(series.median())
        mad = float(np.median(np.abs(series - median)))
        # Guard against zero MAD (e.g. packet_loss in healthy state)
        effective_mad = max(mad, MIN_MAD_EPSILON)
        lower = median - MAD_THRESHOLD_MULTIPLIER * effective_mad
        upper = median + MAD_THRESHOLD_MULTIPLIER * effective_mad
        
        # Non-negative constraints for physical metrics
        lower = max(0.0, lower)
        
        bounds[col] = {
            "median": median,
            "mad": mad,
            "effective_mad": effective_mad,
            "lower_bound": lower,
            "upper_bound": upper,
        }
    return bounds


def filter_clean_telemetry(
    df_raw: pd.DataFrame,
    incidents: Dict[str, List[datetime]],
    min_clean_rows: int = DEFAULT_MIN_CLEAN_ROWS,
) -> Tuple[pd.DataFrame, Dict[str, Any], Dict[str, Dict[str, float]]]:
    """
    Filters raw telemetry according to Step 1 requirements:
    1. Real probe measurements (packet_loss not null, not imputed).
    2. Proximity exclusion within 30 min of incident / alert / probe failure.
    3. Robust bounds exclusion (median +/- 6 MAD per feature).
    """
    total_fetched = len(df_raw)
    exclusion_log: Dict[str, Any] = {
        "total_fetched": total_fetched,
        "excluded_missing_or_imputed": 0,
        "excluded_near_v1_risk": 0,
        "excluded_near_alert": 0,
        "excluded_near_probe_fail": 0,
        "excluded_mad_outliers": {f: 0 for f in BASE_FEATURES},
        "total_excluded": 0,
        "clean_rows_remaining": 0,
    }

    if df_raw.empty:
        return pd.DataFrame(columns=BASE_FEATURES), exclusion_log, {}

    # Normalize timestamp
    df = df_raw.copy()
    df["timestamp"] = pd.to_datetime(df["timestamp"], utc=True)

    # Rule 1: Real probe measurements only
    valid_mask = (
        df["packet_loss_percent"].notnull()
        & df["latency_ms"].notnull()
        & df["cpu_percent"].notnull()
        & df["memory_percent"].notnull()
    )
    # Check if is_imputed column exists
    if "is_imputed" in df.columns:
        valid_mask &= (df["is_imputed"] != True)

    missing_count = int((~valid_mask).sum())
    exclusion_log["excluded_missing_or_imputed"] = missing_count
    df = df[valid_mask].copy()

    # Rule 2: Incident Proximity Exclusion (+/- 30 minutes)
    exclusion_window = timedelta(minutes=INCIDENT_EXCLUSION_MINUTES)
    incident_ts_risk = incidents.get("v1_risk_ge_50", [])
    incident_ts_alert = incidents.get("alerts", [])
    incident_ts_fail = incidents.get("latency_probe_failures", [])

    is_near_risk = pd.Series(False, index=df.index)
    for inc_t in incident_ts_risk:
        is_near_risk |= (df["timestamp"] >= inc_t - exclusion_window) & (df["timestamp"] <= inc_t + exclusion_window)

    is_near_alert = pd.Series(False, index=df.index)
    for inc_t in incident_ts_alert:
        is_near_alert |= (df["timestamp"] >= inc_t - exclusion_window) & (df["timestamp"] <= inc_t + exclusion_window)

    is_near_fail = pd.Series(False, index=df.index)
    for inc_t in incident_ts_fail:
        is_near_fail |= (df["timestamp"] >= inc_t - exclusion_window) & (df["timestamp"] <= inc_t + exclusion_window)

    exclusion_log["excluded_near_v1_risk"] = int(is_near_risk.sum())
    exclusion_log["excluded_near_alert"] = int(is_near_alert.sum())
    exclusion_log["excluded_near_probe_fail"] = int(is_near_fail.sum())

    incident_mask = ~(is_near_risk | is_near_alert | is_near_fail)
    df = df[incident_mask].copy()

    # Rule 3: Robust Outlier Bounds (Median +/- 6 MAD)
    bounds = compute_robust_bounds(df)
    mad_mask = pd.Series(True, index=df.index)

    for col in BASE_FEATURES:
        b = bounds[col]
        # For packet loss where MAD is 0, allow healthy up to 0.05%
        if b["mad"] < MIN_MAD_EPSILON and col == "packet_loss_percent":
            col_in_bound = (df[col] <= 0.05)
        else:
            col_in_bound = (df[col] >= b["lower_bound"]) & (df[col] <= b["upper_bound"])
        
        outliers_count = int((~col_in_bound).sum())
        exclusion_log["excluded_mad_outliers"][col] = outliers_count
        mad_mask &= col_in_bound

    df_clean = df[mad_mask].copy()

    total_clean = len(df_clean)
    exclusion_log["total_excluded"] = total_fetched - total_clean
    exclusion_log["clean_rows_remaining"] = total_clean

    return df_clean, exclusion_log, bounds


def extract_healthy_live_data(
    days: int = DEFAULT_EXTRACTION_DAYS,
    min_clean_rows: int = DEFAULT_MIN_CLEAN_ROWS,
    dry_run: bool = False,
) -> Tuple[pd.DataFrame, Dict[str, Any], Dict[str, Any]]:
    """
    Entrypoint for Step 1.
    Connects to database, extracts live data, filters incidents and outliers,
    and returns (clean_df, exclusion_log, baseline_statistics).
    """
    conn, db_type = get_db_connection()
    try:
        df_raw = fetch_raw_telemetry(conn, db_type, days)
        incidents = fetch_incident_timestamps(conn, db_type, days)
    finally:
        conn.close()

    df_clean, exclusion_log, bounds = filter_clean_telemetry(df_raw, incidents, min_clean_rows)

    # Compute empirical baseline statistics directly from clean rows
    stats: Dict[str, Any] = {}
    if not df_clean.empty:
        for f in BASE_FEATURES:
            s = df_clean[f].astype(float)
            stats[f] = {
                "count": int(len(s)),
                "mean": round(float(s.mean()), 4),
                "std": round(float(s.std()), 4),
                "min": round(float(s.min()), 4),
                "p1": round(float(s.quantile(0.01)), 4),
                "p50": round(float(s.median()), 4),
                "p99": round(float(s.quantile(0.99)), 4),
                "max": round(float(s.max()), 4),
                "mad": round(float(bounds.get(f, {}).get("mad", 0.0)), 4),
            }

    # Refuse to train if fewer than min_clean_rows remain
    if len(df_clean) < min_clean_rows:
        msg = (
            f"Safety Gate Refusal: Only {len(df_clean):,} clean rows remain after exclusions "
            f"(threshold is {min_clean_rows:,}). Pipeline refuses to train on insufficient live data."
        )
        if dry_run:
            print(f"[DRY-RUN NOTICE] {msg}")
        else:
            raise InsufficientCleanDataError(msg)

    return df_clean, exclusion_log, stats
