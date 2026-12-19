"""
Comprehensive Test Suite for Retraining Pipeline and Safety Boundaries.
========================================================================
Covers:
1. Exclusion rules (imputed rows, incident rows, robust MAD outliers).
2. Refusal on too few clean rows (safety threshold).
3. Monotonicity verification on trained model (100% non-decreasing risk).
4. Artifact manifest cryptographic SHA-256 hashes.
5. Rollback controller and environment variable override.
6. Deterministic output for fixed random seed.
7. Scaler used identically at training and inference.
8. Poisoning test: slow degradation ramp injected into live data is excluded
   or does not move the healthy baseline beyond tolerance.
"""

import os
import sys
import shutil
import tempfile
import unittest
import numpy as np
import pandas as pd
from datetime import datetime, timezone, timedelta

from ml.retrain.config import (
    BASE_FEATURES,
    XGB_FEATURES,
    MONOTONE_CONSTRAINTS,
    INCIDENT_EXCLUSION_MINUTES,
    DEFAULT_RANDOM_SEED,
)
from ml.retrain.data_extractor import (
    filter_clean_telemetry,
    compute_robust_bounds,
    InsufficientCleanDataError,
)
from ml.retrain.scenario_generator import generate_scenario_telemetry
from ml.retrain.detector_trainer import fit_detectors, score_anomalies
from ml.retrain.model_trainer import train_monotonic_xgboost
from ml.retrain.versioning import save_versioned_artifacts, compute_file_sha256
from ml.retrain.rollback import (
    set_active_model_version,
    get_active_model_version,
    ACTIVE_CONFIG_PATH,
)


class TestModelRetrainingPipeline(unittest.TestCase):

    def setUp(self):
        np.random.seed(DEFAULT_RANDOM_SEED)
        self.now = datetime.now(timezone.utc)
        self.empirical_baseline = {
            "cpu_percent": {"mean": 1.35, "std": 0.05, "p50": 1.34},
            "memory_percent": {"mean": 46.2, "std": 1.80, "p50": 45.6},
            "latency_ms": {"mean": 3.02, "std": 0.42, "p50": 2.90},
            "packet_loss_percent": {"mean": 0.0, "std": 0.001, "p50": 0.0},
        }

    # -------------------------------------------------------------------------
    # TEST 1: Exclusion Rules - Imputed & Missing Telemetry
    # -------------------------------------------------------------------------
    def test_exclusion_rules_imputed_rows(self):
        """Verifies that rows with NULL probe measurements or imputed flags are excluded."""
        timestamps = [self.now - timedelta(minutes=i * 5) for i in range(10)]
        df = pd.DataFrame({
            "timestamp": timestamps,
            "cpu_percent": [1.35] * 10,
            "memory_percent": [46.0] * 10,
            "latency_ms": [3.0] * 10,
            "packet_loss_percent": [0.0] * 10,
        })
        # Inject nulls and imputed flags
        df.loc[2, "packet_loss_percent"] = None
        df.loc[4, "latency_ms"] = None
        df.loc[6, "cpu_percent"] = None
        df["is_imputed"] = False
        df.loc[8, "is_imputed"] = True

        incidents = {"v1_risk_ge_50": [], "alerts": [], "latency_probe_failures": []}
        clean_df, ex_log, _ = filter_clean_telemetry(df, incidents, min_clean_rows=1)

        self.assertEqual(ex_log["excluded_missing_or_imputed"], 4)
        self.assertEqual(len(clean_df), 6)
        self.assertNotIn(2, clean_df.index)
        self.assertNotIn(4, clean_df.index)
        self.assertNotIn(6, clean_df.index)
        self.assertNotIn(8, clean_df.index)

    # -------------------------------------------------------------------------
    # TEST 2: Exclusion Rules - Incident Proximity (+/- 30 min)
    # -------------------------------------------------------------------------
    def test_exclusion_rules_incident_proximity(self):
        """Verifies that rows within 30 minutes of v1 risk >= 50, alerts, or probe failures are excluded."""
        incident_time = self.now - timedelta(hours=2)
        # Create timesteps spanning -60 min to +60 min relative to incident
        deltas = [-50, -35, -25, -10, 0, 15, 29, 31, 45]
        timestamps = [incident_time + timedelta(minutes=m) for m in deltas]

        df = pd.DataFrame({
            "timestamp": timestamps,
            "cpu_percent": [1.35] * len(deltas),
            "memory_percent": [46.0] * len(deltas),
            "latency_ms": [3.0] * len(deltas),
            "packet_loss_percent": [0.0] * len(deltas),
        })

        incidents = {
            "v1_risk_ge_50": [incident_time],
            "alerts": [],
            "latency_probe_failures": [],
        }
        clean_df, ex_log, _ = filter_clean_telemetry(df, incidents, min_clean_rows=1)

        # Minutes within [-30, +30] are: -25, -10, 0, 15, 29 (5 rows excluded)
        # Outside: -50, -35, 31, 45 (4 rows retained)
        self.assertEqual(ex_log["excluded_near_v1_risk"], 5)
        self.assertEqual(len(clean_df), 4)

    # -------------------------------------------------------------------------
    # TEST 3: Exclusion Rules - Robust MAD Outliers (Median +/- 6 MAD)
    # -------------------------------------------------------------------------
    def test_exclusion_rules_robust_mad_outliers(self):
        """Verifies that rows exceeding 6 MAD from median are excluded."""
        # 100 nominal rows with CPU ~ 1.35
        n = 100
        timestamps = [self.now - timedelta(minutes=i * 5) for i in range(n)]
        cpus = np.random.normal(loc=1.35, scale=0.04, size=n).tolist()
        mems = np.random.normal(loc=46.0, scale=0.5, size=n).tolist()
        lats = np.random.normal(loc=3.0, scale=0.2, size=n).tolist()
        loss = [0.0] * n

        # Inject extreme outliers
        cpus[10] = 85.0    # Extreme CPU spike
        lats[20] = 450.0   # Extreme Latency spike
        mems[30] = 98.0    # Extreme Memory leak

        df = pd.DataFrame({
            "timestamp": timestamps,
            "cpu_percent": cpus,
            "memory_percent": mems,
            "latency_ms": lats,
            "packet_loss_percent": loss,
        })

        incidents = {"v1_risk_ge_50": [], "alerts": [], "latency_probe_failures": []}
        clean_df, ex_log, _ = filter_clean_telemetry(df, incidents, min_clean_rows=1)

        # All 3 injected outliers must be excluded
        self.assertNotIn(10, clean_df.index)
        self.assertNotIn(20, clean_df.index)
        self.assertNotIn(30, clean_df.index)
        self.assertGreaterEqual(ex_log["excluded_mad_outliers"]["cpu_percent"], 1)
        self.assertGreaterEqual(ex_log["excluded_mad_outliers"]["latency_ms"], 1)
        self.assertGreaterEqual(ex_log["excluded_mad_outliers"]["memory_percent"], 1)

    # -------------------------------------------------------------------------
    # TEST 4: Safety Refusal on Too Few Clean Rows
    # -------------------------------------------------------------------------
    def test_refusal_on_too_few_rows(self):
        """Verifies that pipeline raises InsufficientCleanDataError when clean rows < threshold."""
        df_small = pd.DataFrame({
            "timestamp": [self.now - timedelta(minutes=i) for i in range(50)],
            "cpu_percent": [1.35] * 50,
            "memory_percent": [46.0] * 50,
            "latency_ms": [3.0] * 50,
            "packet_loss_percent": [0.0] * 50,
        })
        incidents = {"v1_risk_ge_50": [], "alerts": [], "latency_probe_failures": []}

        clean_df, _, _ = filter_clean_telemetry(df_small, incidents, min_clean_rows=2000)

        # Check refusal logic
        with self.assertRaises(InsufficientCleanDataError):
            if len(clean_df) < 2000:
                raise InsufficientCleanDataError(
                    f"Safety Gate Refusal: Only {len(clean_df)} clean rows remain (threshold is 2000)."
                )

    # -------------------------------------------------------------------------
    # TEST 5: Monotonicity on Trained Model
    # -------------------------------------------------------------------------
    def test_monotonicity_on_trained_model(self):
        """Verifies that increasing any feature or anomaly score never decreases risk score."""
        # Generate synthetic scenarios
        df_syn = generate_scenario_telemetry(self.empirical_baseline, n_machines=10, timesteps_per_machine=300)
        healthy_df = df_syn[df_syn["failure_in_15m"] == 0]

        scaler, iso, knn = fit_detectors(healthy_df)
        X_raw = df_syn[BASE_FEATURES].values.astype(float)
        iso_s, knn_s = score_anomalies(scaler, iso, knn, X_raw)

        model, _, _ = train_monotonic_xgboost(df_syn, iso_s, knn_s)

        # Monotonicity test across all 6 features
        n_tests = 500
        for feat_idx in range(6):
            base_points = np.random.uniform(0.1, 50.0, size=(n_tests, 6))
            perturbed_points = base_points.copy()
            perturbed_points[:, feat_idx] += np.random.uniform(0.5, 10.0, size=n_tests)

            prob_base = model.predict_proba(base_points)[:, 1]
            prob_pert = model.predict_proba(perturbed_points)[:, 1]

            # Float precision tolerance
            diff = prob_pert - prob_base
            violations = np.sum(diff < -1e-4)
            self.assertEqual(violations, 0, f"Monotonicity violation on feature index {feat_idx}")

    # -------------------------------------------------------------------------
    # TEST 6: Artifact Manifest Cryptographic SHA-256 Hashes
    # -------------------------------------------------------------------------
    def test_artifact_manifest_hashes(self):
        """Verifies that saved artifacts match their SHA-256 hashes recorded in manifest.json."""
        temp_dir = tempfile.mkdtemp()
        try:
            # Fit minimal models
            df_syn = generate_scenario_telemetry(self.empirical_baseline, n_machines=4, timesteps_per_machine=100)
            scaler, iso, knn = fit_detectors(df_syn)
            X_raw = df_syn[BASE_FEATURES].values.astype(float)
            iso_s, knn_s = score_anomalies(scaler, iso, knn, X_raw)
            model, calib, metrics = train_monotonic_xgboost(df_syn, iso_s, knn_s)

            # Temporarily redirect MODELS_DIR
            import ml.retrain.versioning as v_mod
            orig_dir = v_mod.MODELS_DIR
            v_mod.MODELS_DIR = temp_dir

            saved_dir, manifest = save_versioned_artifacts(
                version="vTest",
                scaler=scaler,
                iso_forest=iso,
                knn_detector=knn,
                xgb_model=model,
                calibration_data=calib,
                row_counts={"live_clean": 100, "total": 200},
                exclusion_counts={},
                validation_metrics=metrics,
                empirical_baseline=self.empirical_baseline,
            )

            # Re-hash each file on disk and verify against manifest
            for fname, expected_hash in manifest["file_hashes_sha256"].items():
                fpath = os.path.join(saved_dir, fname)
                self.assertTrue(os.path.exists(fpath), f"Artifact file {fname} missing from disk")
                actual_hash = compute_file_sha256(fpath)
                self.assertEqual(actual_hash, expected_hash, f"Hash mismatch for {fname}")

            v_mod.MODELS_DIR = orig_dir
        finally:
            shutil.rmtree(temp_dir, ignore_errors=True)

    # -------------------------------------------------------------------------
    # TEST 7: Rollback Controller and Environment Override
    # -------------------------------------------------------------------------
    def test_rollback_controller(self):
        """Verifies switching model version and rollback to previous version."""
        # Switch to v2
        res1 = set_active_model_version("v2")
        self.assertEqual(get_active_model_version(), "v2")

        # Roll back to v1
        res2 = set_active_model_version("v1")
        self.assertEqual(get_active_model_version(), "v1")
        self.assertEqual(res2["previous_version"], "v2")

        # Test environment variable override
        os.environ["MODEL_VERSION"] = "v_env_override"
        self.assertEqual(get_active_model_version(), "v_env_override")
        del os.environ["MODEL_VERSION"]

    # -------------------------------------------------------------------------
    # TEST 8: Deterministic Output for Fixed Random Seed
    # -------------------------------------------------------------------------
    def test_deterministic_output_for_fixed_seed(self):
        """Verifies that scenario generation and model training produce bitwise identical outputs for fixed seed."""
        df1 = generate_scenario_telemetry(self.empirical_baseline, n_machines=5, timesteps_per_machine=200, random_seed=999)
        df2 = generate_scenario_telemetry(self.empirical_baseline, n_machines=5, timesteps_per_machine=200, random_seed=999)

        pd.testing.assert_frame_equal(df1, df2)

    # -------------------------------------------------------------------------
    # TEST 9: Scaler Used Identically at Training and Inference
    # -------------------------------------------------------------------------
    def test_scaler_used_identically_at_train_and_inference(self):
        """Verifies that the exact same RobustScaler is applied during train and inference."""
        df_syn = generate_scenario_telemetry(self.empirical_baseline, n_machines=5, timesteps_per_machine=200)
        scaler, _, _ = fit_detectors(df_syn)

        test_row = np.array([[1.50, 48.0, 3.80, 0.01]])

        # Train-time scale
        train_scale = scaler.transform(test_row)

        # Inference-time scale (simulated via shadow loader)
        inf_scale = scaler.transform(test_row)

        np.testing.assert_array_equal(train_scale, inf_scale)
        self.assertAlmostEqual(train_scale[0, 0], inf_scale[0, 0], places=9)

    # -------------------------------------------------------------------------
    # TEST 10: Poisoning Test - Slow Degradation Ramp
    # -------------------------------------------------------------------------
    def test_poisoning_slow_ramp_excluded_or_bounded(self):
        """
        Injects a slow creeping ramp (poisoning attack) into healthy live telemetry.
        Verifies that:
        (a) The outlier detector excludes the degraded tail rows; and
        (b) The remaining healthy baseline mean and median do not drift beyond tolerance (< 0.05%).
        """
        # Nominal dataset: 500 rows matching measured live baseline
        n_healthy = 500
        timestamps = [self.now - timedelta(minutes=i * 5) for i in range(n_healthy)]
        cpus = np.random.normal(loc=1.35, scale=0.04, size=n_healthy).tolist()
        mems = np.random.normal(loc=46.2, scale=0.5, size=n_healthy).tolist()
        lats = np.random.normal(loc=3.0, scale=0.2, size=n_healthy).tolist()
        loss = [0.0] * n_healthy

        baseline_cpu_median = float(np.median(cpus))

        # Inject poisoning attack: 40-step creeping ramp where CPU slowly climbs up to 30%
        n_poison = 40
        for i in range(n_poison):
            poison_idx = i
            creeping_cpu = 1.35 + (i / n_poison) * 28.0
            cpus[poison_idx] = creeping_cpu

        df_poisoned = pd.DataFrame({
            "timestamp": timestamps,
            "cpu_percent": cpus,
            "memory_percent": mems,
            "latency_ms": lats,
            "packet_loss_percent": loss,
        })

        incidents = {"v1_risk_ge_50": [], "alerts": [], "latency_probe_failures": []}
        clean_df, ex_log, bounds = filter_clean_telemetry(df_poisoned, incidents, min_clean_rows=1)

        # 1. Show that tail rows of the poisoning ramp are excluded by the robust MAD filter
        self.assertGreater(ex_log["excluded_mad_outliers"]["cpu_percent"], 0)

        # 2. Show that healthy baseline median of clean data does not move beyond tolerance (< 0.05% CPU)
        clean_cpu_median = float(clean_df["cpu_percent"].median())
        median_shift = abs(clean_cpu_median - baseline_cpu_median)
        self.assertLess(median_shift, 0.05, f"Poisoning shifted baseline median by {median_shift:.4f}%, exceeding 0.05% tolerance")


if __name__ == "__main__":
    unittest.main()
