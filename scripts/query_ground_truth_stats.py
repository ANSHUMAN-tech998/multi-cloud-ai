"""
Step 0: Ground Truth Live Statistics Query
===========================================
Queries live telemetry from AWS RDS for the last 7 days and 14 days,
filtering strictly for rows with real probe measurements:
- packet_loss_percent IS NOT NULL
- latency_ms IS NOT NULL
- cpu_utilization IS NOT NULL
- memory_utilization IS NOT NULL

Computes and prints: Mean, Std, Min, p1, p50 (Median), p99, Max per feature.
All baselines in the retraining pipeline derive from this query at runtime.
"""

import os
import sys
import psycopg2
import pandas as pd
import numpy as np

# RDS Connection parameters
DB_HOST = "multicloud-db.cvs2smawsfl5.ap-south-1.rds.amazonaws.com"
DB_PORT = 5432
DB_NAME = "postgres"
DB_USER = "postgres"
DB_PASS = os.environ["DB_PASSWORD"]

FEATURES = ["cpu_percent", "memory_percent", "latency_ms", "packet_loss_percent"]


def get_live_connection():
    return psycopg2.connect(
        dbname=DB_NAME,
        user=DB_USER,
        password=DB_PASS,
        host=DB_HOST,
        port=DB_PORT,
        connect_timeout=15,
    )


def compute_statistics_table(df: pd.DataFrame, title: str):
    print("=" * 85)
    print(f"GROUND TRUTH LIVE STATISTICS: {title}")
    print("=" * 85)
    print(f"Total Rows with Real Probe Measurements: {len(df)}")
    if len(df) == 0:
        print("No rows found in this window.")
        return None
    print(f"Start Timestamp: {df['timestamp'].min()}")
    print(f"End Timestamp:   {df['timestamp'].max()}")
    print("-" * 85)

    stats = []
    for f in FEATURES:
        s = df[f].astype(float)
        stats.append({
            "Feature": f,
            "Mean": round(float(s.mean()), 4),
            "Std": round(float(s.std()), 4),
            "Min": round(float(s.min()), 4),
            "p1": round(float(s.quantile(0.01)), 4),
            "p50 (Median)": round(float(s.median()), 4),
            "p99": round(float(s.quantile(0.99)), 4),
            "Max": round(float(s.max()), 4),
        })

    stats_df = pd.DataFrame(stats)
    print(stats_df.to_string(index=False))
    print("=" * 85)
    return stats_df


def run_step_0_query():
    conn = get_live_connection()
    try:
        # 7-day query
        query_7d = """
        SELECT 
            m.id,
            m.timestamp,
            m.cpu_utilization AS cpu_percent,
            m.memory_utilization AS memory_percent,
            m.latency_ms,
            m.packet_loss_percent
        FROM metrics m
        WHERE m.timestamp >= NOW() - INTERVAL '7 days'
          AND m.packet_loss_percent IS NOT NULL
          AND m.latency_ms IS NOT NULL
          AND m.cpu_utilization IS NOT NULL
          AND m.memory_utilization IS NOT NULL
        ORDER BY m.timestamp ASC;
        """
        df_7d = pd.read_sql_query(query_7d, conn)
        stats_7d = compute_statistics_table(df_7d, "7-Day Live Production Window")

        # 14-day query (Pipeline default extraction window)
        query_14d = """
        SELECT 
            m.id,
            m.timestamp,
            m.cpu_utilization AS cpu_percent,
            m.memory_utilization AS memory_percent,
            m.latency_ms,
            m.packet_loss_percent
        FROM metrics m
        WHERE m.timestamp >= NOW() - INTERVAL '14 days'
          AND m.packet_loss_percent IS NOT NULL
          AND m.latency_ms IS NOT NULL
          AND m.cpu_utilization IS NOT NULL
          AND m.memory_utilization IS NOT NULL
        ORDER BY m.timestamp ASC;
        """
        df_14d = pd.read_sql_query(query_14d, conn)
        stats_14d = compute_statistics_table(df_14d, "14-Day Live Production Window")

        return stats_7d, stats_14d
    finally:
        conn.close()


if __name__ == "__main__":
    run_step_0_query()

