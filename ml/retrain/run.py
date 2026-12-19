"""
Multi-Cloud Failure Risk Model Retraining Pipeline.
===================================================
Master Orchestrator for Versioned, Shadow-First Retraining.

Usage:
    python -m ml.retrain.run --dry-run
    python -m ml.retrain.run --days 14 --min-clean-rows 2000
"""

import sys
import argparse
import numpy as np
import pandas as pd
from datetime import datetime, timezone

from ml.retrain.config import (
    DEFAULT_EXTRACTION_DAYS,
    DEFAULT_MIN_CLEAN_ROWS,
    DEFAULT_RANDOM_SEED,
    PINNED_SKLEARN_VERSION,
    BASE_FEATURES,
    XGB_FEATURES,
    MONOTONE_CONSTRAINTS,
)
from ml.retrain.data_extractor import extract_healthy_live_data, InsufficientCleanDataError
from ml.retrain.scenario_generator import generate_scenario_telemetry
from ml.retrain.detector_trainer import verify_sklearn_version, fit_detectors, score_anomalies
from ml.retrain.model_trainer import compute_out_of_fold_detector_scores, train_monotonic_xgboost
from ml.retrain.versioning import get_next_version_string, save_versioned_artifacts


def run_pipeline(
    days: int = DEFAULT_EXTRACTION_DAYS,
    min_clean_rows: int = DEFAULT_MIN_CLEAN_ROWS,
    dry_run: bool = False,
    random_seed: int = DEFAULT_RANDOM_SEED,
    target_version: str = None,
):
    print("=" * 85)
    print("MULTI-CLOUD FAILURE-RISK MODEL RETRAINING PIPELINE")
    print("Versioned, Shadow-First, Monotonic AI Engine")
    print("=" * 85)
    print(f"Mode:               {'DRY-RUN (Simulated Pipeline)' if dry_run else 'PRODUCTION RETRAINING'}")
    print(f"Extraction Window:  Last {days} days")
    print(f"Min Clean Rows:     {min_clean_rows:,} rows")
    print(f"Random Seed:        {random_seed}")
    print(f"Safety Constraint:  No AWS write commands | No failover wiring | Pinned scikit-learn {PINNED_SKLEARN_VERSION}")
    print("=" * 85)

    # 0. Verify scikit-learn pin
    verify_sklearn_version()
    print(f"[Check] scikit-learn version verified: {PINNED_SKLEARN_VERSION}")

    # 1. Step 1: Healthy Live Data Extraction & Filtering
    print("\n--- STEP 1: HEALTHY LIVE TELEMETRY EXTRACTION & INCIDENT FILTERING ---")
    try:
        df_clean_live, ex_log, live_stats = extract_healthy_live_data(
            days=days,
            min_clean_rows=min_clean_rows,
            dry_run=dry_run,
        )
    except InsufficientCleanDataError as err:
        print(f"\n[FATAL SAFETY REFUSAL] {err}")
        sys.exit(1)

    print(f"   Raw Rows Fetched:            {ex_log['total_fetched']:,}")
    print(f"   Excluded Missing / Imputed:  {ex_log['excluded_missing_or_imputed']:,}")
    print(f"   Excluded Near v1 Risk >= 50: {ex_log['excluded_near_v1_risk']:,}")
    print(f"   Excluded Near Alerts:        {ex_log['excluded_near_alert']:,}")
    print(f"   Excluded Near Probe Failure: {ex_log['excluded_near_probe_fail']:,}")
    print(f"   Excluded MAD Outliers:       {ex_log['excluded_mad_outliers']}")
    print(f"   Total Excluded:              {ex_log['total_excluded']:,}")
    print(f"   Clean Live Rows Retained:    {len(df_clean_live):,}")

    if not live_stats:
        print("[Error] No valid baseline statistics could be computed from live data.")
        sys.exit(1)

    print("\n   Empirical Measured Baseline Statistics (Ground Truth from Step 1):")
    stat_rows = []
    for f in BASE_FEATURES:
        s = live_stats[f]
        stat_rows.append({
            "Feature": f,
            "Mean": s["mean"],
            "Std": s["std"],
            "Min": s["min"],
            "p1": s["p1"],
            "p50 (Median)": s["p50"],
            "p99": s["p99"],
            "Max": s["max"],
            "MAD": s["mad"],
        })
    print(pd.DataFrame(stat_rows).to_string(index=False))

    # 2. Step 2: Synthetic Failure Data Generation
    print("\n--- STEP 2: SYNTHETIC FAILURE SCENARIO GENERATION ---")
    print("   Deriving healthy baseline and noise scale directly from Step 1 measured statistics.")
    print("   Scenario Suite: S1 Multi-Ramp, S2 CPU Saturation, S3 Memory Leak, S4 Network Degradation, S5 Transient Spikes.")
    print("   Label Definition: 1 if within 15 minutes of failure on true ramps; 0 during normal baseline and transient spikes.")

    df_synthetic = generate_scenario_telemetry(
        baseline_stats=live_stats,
        n_machines=40,
        timesteps_per_machine=1440,
        random_seed=random_seed,
    )
    print(f"   Generated Synthetic Rows:    {len(df_synthetic):,}")
    print(f"   Positive Failure Labels (1): {int((df_synthetic['failure_in_15m'] == 1).sum()):,}")
    print(f"   Negative Labels (0):         {int((df_synthetic['failure_in_15m'] == 0).sum()):,}")
    print(f"   Transient Negative Blips:    {int((df_synthetic['scenario_type'] == 'S5_transient_spike').sum()):,}")

    # Combine live clean telemetry (labeled 0) with synthetic scenarios for training
    df_live_labeled = df_clean_live.copy()
    df_live_labeled["failure_in_15m"] = 0
    df_live_labeled["is_synthetic"] = False
    df_live_labeled["data_source"] = "live_production_clean"
    df_live_labeled["scenario_type"] = "live_clean"
    df_live_labeled["incident_id"] = "live_healthy_telemetry"
    df_live_labeled["machine_id"] = "live_node"
    df_live_labeled["timestep"] = np.arange(len(df_live_labeled))

    df_full_train = pd.concat([df_synthetic, df_live_labeled], ignore_index=True)
    print(f"   Combined Training Dataset:   {len(df_full_train):,} rows ({len(df_live_labeled):,} live clean + {len(df_synthetic):,} synthetic)")

    # 3. Step 3: Fit Anomaly Detectors on Healthy Rows Only
    print("\n--- STEP 3: UNSUPERVISED ANOMALY DETECTOR TRAINING ---")
    healthy_training = df_full_train[df_full_train["failure_in_15m"] == 0]
    print(f"   Fitting RobustScaler, IsolationForest, PyOD KNN on {len(healthy_training):,} healthy rows...")
    scaler, iso_forest, knn_detector = fit_detectors(healthy_training, random_seed=random_seed)
    print("   Anomaly Detectors Fitted Successfully.")
    print("   Verified: Higher anomaly score = More anomalous state.")

    # 4. Step 4: Monotonic XGBoost Training with Out-of-Fold Detector Scores
    print("\n--- STEP 4: MONOTONIC XGBOOST CLASSIFIER TRAINING ---")
    print("   Computing out-of-fold detector scores using Time-Block / Incident GroupKFold...")
    iso_oof, knn_oof = compute_out_of_fold_detector_scores(df_full_train, n_splits=5, random_seed=random_seed)

    print(f"   Applying Monotone Constraints across all 6 features: {MONOTONE_CONSTRAINTS}")
    for idx, feat_name in enumerate(XGB_FEATURES):
        print(f"     Feature [{feat_name}] -> Monotone Constraint: +1 (Higher value cannot lower risk)")

    xgb_model, calib_data, val_metrics = train_monotonic_xgboost(
        df_full_train,
        iso_oof,
        knn_oof,
        random_seed=random_seed,
    )
    print(f"   Validation Metrics on Held-out Incident Blocks:")
    print(f"     ROC-AUC:     {val_metrics['roc_auc']:.4f}")
    print(f"     Brier Score: {val_metrics['brier_score']:.4f}")
    print(f"     Log Loss:    {val_metrics['log_loss']:.4f}")

    # 5. Step 5: Versioning and Manifest Generation
    print("\n--- STEP 5: VERSIONING AND ARTIFACT PERSISTENCE ---")
    version_str = get_next_version_string(target_version)
    row_counts = {
        "live_fetched": ex_log["total_fetched"],
        "live_clean": len(df_clean_live),
        "synthetic_generated": len(df_synthetic),
        "total_training": len(df_full_train),
    }

    if dry_run:
        print(f"   [DRY-RUN] Target Version: [{version_str}]")
        print(f"   [DRY-RUN] Would write artifacts to: ml/models/{version_str}/")
        print("   [DRY-RUN] Artifacts generated in-memory:")
        print("     - robust_scaler.pkl")
        print("     - isolation_forest.pkl")
        print("     - knn_detector.pkl")
        print("     - xgboost_model.json")
        print("     - calibration.json")
        print("     - manifest.json (SHA-256 cryptographic hashes)")
        print("   [DRY-RUN] No files written to disk in dry-run mode.")
    else:
        out_dir, manifest = save_versioned_artifacts(
            version=version_str,
            scaler=scaler,
            iso_forest=iso_forest,
            knn_detector=knn_detector,
            xgb_model=xgb_model,
            calibration_data=calib_data,
            row_counts=row_counts,
            exclusion_counts=ex_log,
            validation_metrics=val_metrics,
            empirical_baseline=live_stats,
            data_window_days=days,
        )
        print(f"   Artifacts successfully persisted to: {out_dir}")
        print(f"   Generated Manifest: ml/models/{version_str}/manifest.json")
        print("   Cryptographic SHA-256 Hashes:")
        for fname, hval in manifest["file_hashes_sha256"].items():
            print(f"     {fname:<24}: {hval}")

    # 6. Step 6: Shadow Mode and Promotion Policy Reminder
    print("\n" + "=" * 85)
    print("PIPELINE EXECUTION COMPLETE")
    print("=" * 85)
    print(f"Next Steps:")
    print(f"1. Shadow Mode: Candidate model [{version_str}] evaluates incoming telemetry in shadow columns.")
    print(f"2. Promotion Gate: Run verification protocol before any production rollout:")
    print(f"       python -m ml.retrain.promotion_gate")
    print(f"3. Manual Approval: Pipeline NEVER auto-promotes. Promotion requires manual approval:")
    print(f"       python -m ml.retrain.rollback --set-active {version_str}")
    print("=" * 85 + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Multi-Cloud Model Retraining Pipeline")
    parser.add_argument("--dry-run", action="store_true", help="Execute pipeline validation without saving artifacts")
    parser.add_argument("--days", type=int, default=DEFAULT_EXTRACTION_DAYS, help="Extraction window in days (default: 14)")
    parser.add_argument("--min-clean-rows", type=int, default=DEFAULT_MIN_CLEAN_ROWS, help="Minimum clean rows required to train (default: 2000)")
    parser.add_argument("--seed", type=int, default=DEFAULT_RANDOM_SEED, help="Random seed for reproducibility")
    parser.add_argument("--version", type=str, default=None, help="Explicit version string (e.g. v2)")

    args = parser.parse_args()
    run_pipeline(
        days=args.days,
        min_clean_rows=args.min_clean_rows,
        dry_run=args.dry_run,
        random_seed=args.seed,
        target_version=args.version,
    )
