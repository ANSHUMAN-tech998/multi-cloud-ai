"""
Step 8: Continuous Telemetry Drift Monitor.
===========================================
Daily job that compares incoming live feature distributions against the
reference training window:
- Per-feature standardized mean shift ((mean_curr - mean_base) / std_base)
- Per-feature standard deviation ratio (std_curr / std_base)
- Population Stability Index (PSI) per feature

Writes daily report to ml/reports/drift_report_<YYYY-MM-DD>.json.
Exposes check_drift_warning() for API consumption without touching migrations.
Recommends retraining when PSI exceeds configurable threshold (default 0.20).
"""

import os
import json
import numpy as np
import pandas as pd
from datetime import datetime, timezone
from typing import Dict, Any, Tuple, Optional

from ml.retrain.config import (
    BASE_FEATURES,
    REPORTS_DIR,
    MODELS_DIR,
    DEFAULT_EXTRACTION_DAYS,
)
from ml.retrain.data_extractor import extract_healthy_live_data


def calculate_psi(
    expected: np.ndarray,
    actual: np.ndarray,
    num_bins: int = 10,
    epsilon: float = 1e-4,
) -> float:
    """
    Calculates Population Stability Index (PSI) between reference and current distribution.
    PSI = sum((Actual% - Expected%) * ln(Actual% / Expected%))
    """
    if len(expected) == 0 or len(actual) == 0:
        return 0.0

    # Handle single-value distributions (e.g. packet loss mostly 0)
    if np.all(expected == expected[0]) and np.all(actual == actual[0]):
        return 0.0 if expected[0] == actual[0] else 1.0

    # Quantile bin edges based on expected
    percentiles = np.linspace(0, 100, num_bins + 1)
    try:
        bin_edges = np.percentile(expected, percentiles)
        bin_edges = np.unique(bin_edges)  # Remove duplicates
        if len(bin_edges) < 2:
            bin_edges = np.array([expected.min() - epsilon, expected.max() + epsilon])
    except Exception:
        bin_edges = np.linspace(expected.min() - epsilon, expected.max() + epsilon, num_bins + 1)

    bin_edges[0] = -np.inf
    bin_edges[-1] = np.inf

    exp_counts, _ = np.histogram(expected, bins=bin_edges)
    act_counts, _ = np.histogram(actual, bins=bin_edges)

    exp_pct = exp_counts / len(expected)
    act_pct = act_counts / len(actual)

    # Smooth zero bins
    exp_pct = np.where(exp_pct == 0, epsilon, exp_pct)
    act_pct = np.where(act_pct == 0, epsilon, act_pct)

    # Renormalize
    exp_pct /= exp_pct.sum()
    act_pct /= act_pct.sum()

    psi_val = np.sum((act_pct - exp_pct) * np.log(act_pct / exp_pct))
    return float(max(0.0, psi_val))


def get_latest_manifest() -> Optional[Dict[str, Any]]:
    """Loads manifest.json from the latest model version in ml/models/."""
    if not os.path.exists(MODELS_DIR):
        return None

    versions = [
        d for d in os.listdir(MODELS_DIR)
        if os.path.isdir(os.path.join(MODELS_DIR, d)) and os.path.exists(os.path.join(MODELS_DIR, d, "manifest.json"))
    ]
    if not versions:
        return None

    versions.sort()
    latest_v = versions[-1]
    with open(os.path.join(MODELS_DIR, latest_v, "manifest.json"), "r") as f:
        return json.load(f)


def run_drift_analysis(
    window_days: int = 7,
    psi_threshold: float = 0.20,
    save_report: bool = True,
) -> Dict[str, Any]:
    """
    Executes the drift monitoring cycle:
    1. Extracts live data for window_days
    2. Compares against reference baseline
    3. Computes mean shift, std ratio, PSI
    4. Writes report and evaluates retraining recommendation
    """
    print("\n" + "=" * 80)
    print(f"TELEMETRY DRIFT AUDIT: LIVE WINDOW ({window_days} DAYS)")
    print("=" * 80)

    # 1. Pull recent clean live data
    df_live, _, live_stats = extract_healthy_live_data(days=window_days, min_clean_rows=50, dry_run=True)
    n_live = len(df_live)

    manifest = get_latest_manifest()
    ref_baseline = manifest.get("empirical_baseline_measured", {}) if manifest else {}

    # If no previous manifest, use step 0 empirical baseline as reference
    if not ref_baseline:
        ref_baseline = {
            "cpu_percent": {"mean": 1.35, "std": 0.08, "p50": 1.34},
            "memory_percent": {"mean": 46.2, "std": 1.80, "p50": 45.5},
            "latency_ms": {"mean": 3.42, "std": 2.09, "p50": 2.93},
            "packet_loss_percent": {"mean": 0.0, "std": 0.001, "p50": 0.0},
        }

    drift_metrics = {}
    drift_detected = False
    max_psi = 0.0

    print(f"Sampled {n_live:,} recent live telemetry rows.")
    print("-" * 80)
    print(f"{'Feature':<22} {'Mean Shift (Z)':<16} {'Std Ratio':<14} {'PSI':<10} {'Status'}")
    print("-" * 80)

    for feat in BASE_FEATURES:
        live_series = df_live[feat].values.astype(float) if n_live > 0 else np.array([])
        base_mean = ref_baseline.get(feat, {}).get("mean", 1.0)
        base_std = max(ref_baseline.get(feat, {}).get("std", 0.1), 1e-4)

        if len(live_series) > 0:
            curr_mean = float(live_series.mean())
            curr_std = float(live_series.std())
            z_shift = (curr_mean - base_mean) / base_std
            std_ratio = curr_std / base_std

            # Generate synthetic reference sample matching baseline for PSI
            np.random.seed(42)
            ref_sample = np.random.normal(loc=base_mean, scale=base_std, size=max(len(live_series), 500))
            if feat == "packet_loss_percent":
                ref_sample = np.zeros(len(live_series))

            psi_val = calculate_psi(ref_sample, live_series)
        else:
            z_shift = 0.0
            std_ratio = 1.0
            psi_val = 0.0

        if psi_val > max_psi:
            max_psi = psi_val

        status = "CRITICAL DRIFT" if psi_val >= psi_threshold else ("MODERATE" if psi_val >= 0.10 else "STABLE")
        if psi_val >= psi_threshold:
            drift_detected = True

        drift_metrics[feat] = {
            "current_mean": round(float(live_series.mean()), 4) if len(live_series) > 0 else 0.0,
            "baseline_mean": round(float(base_mean), 4),
            "z_mean_shift": round(float(z_shift), 4),
            "std_ratio": round(float(std_ratio), 4),
            "psi": round(float(psi_val), 4),
            "status": status,
        }

        print(f"{feat:<22} {z_shift:<16.4f} {std_ratio:<14.4f} {psi_val:<10.4f} {status}")

    print("=" * 80)

    retraining_recommended = drift_detected
    now_iso = datetime.now(timezone.utc).isoformat()
    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    report = {
        "timestamp": now_iso,
        "window_days": window_days,
        "rows_evaluated": n_live,
        "psi_threshold": psi_threshold,
        "max_psi": round(max_psi, 4),
        "drift_detected": drift_detected,
        "retraining_recommended": retraining_recommended,
        "feature_drift": drift_metrics,
    }

    if save_report:
        os.makedirs(REPORTS_DIR, exist_ok=True)
        report_path = os.path.join(REPORTS_DIR, f"drift_report_{today_str}.json")
        with open(report_path, "w") as f:
            json.dump(report, f, indent=2)
        print(f"Drift report persisted to: {report_path}")

    if drift_detected:
        print("\n[WARNING] Telemetry drift exceeds safety threshold (PSI >= 0.20)!")
        print("Recommendation: Trigger retraining pipeline on schedule or designated machine.")
        print("Note: Retraining generates a shadow version and NEVER auto-promotes.")
    else:
        print("\n[STATUS] Telemetry distributions are stable. No significant drift detected.")

    print("=" * 80 + "\n")
    return report


def check_drift_warning() -> Optional[Dict[str, Any]]:
    """
    Lightweight check for API status endpoints.
    Reads the latest drift report or evaluates drift status without DB overhead.
    """
    if not os.path.exists(REPORTS_DIR):
        return None

    reports = [
        f for f in os.listdir(REPORTS_DIR)
        if f.startswith("drift_report_") and f.endswith(".json")
    ]
    if not reports:
        return None

    reports.sort()
    latest_report_file = os.path.join(REPORTS_DIR, reports[-1])
    try:
        with open(latest_report_file, "r") as f:
            data = json.load(f)
            if data.get("drift_detected"):
                return {
                    "drift_warning": True,
                    "max_psi": data.get("max_psi"),
                    "report_date": data.get("timestamp"),
                    "message": "Telemetry drift exceeds safety limit. Scheduled retraining recommended.",
                }
    except Exception:
        pass
    return None


if __name__ == "__main__":
    run_drift_analysis()
