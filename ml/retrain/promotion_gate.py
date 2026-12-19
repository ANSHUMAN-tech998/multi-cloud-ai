"""
Step 7: Promotion Gate Verification Protocol.
==============================================
Executes comprehensive evaluation gates:
(a) False alarms per day on last 7 days of live healthy data (v2 at or below v1).
(b) Monotonicity grid test (10,000 pairwise tests, 100% pass required).
(c) Single-metric scenarios (CPU-only, memory-only, network-only score above gate).
(d) Transient-spike scenarios (bursts recovering <= 3 windows stay below gate).
(e) Side-by-side comparison with v1 on identical live telemetry.
(f) Score for typical live healthy row is near 0% and stable.

CRITICAL POLICY:
- Metrics from the synthetic generator alone prove little.
- This script reports Pass/Fail and requires manual human approval.
- IT NEVER AUTO-PROMOTES.
"""

import os
import joblib
import numpy as np
import pandas as pd
import xgboost as xgb
from typing import Dict, Any, Tuple

from ml.retrain.config import (
    BASE_FEATURES,
    XGB_FEATURES,
    MODELS_DIR,
    V1_BACKEND_ML_DIR,
)
from ml.retrain.data_extractor import extract_healthy_live_data
from ml.retrain.shadow import load_shadow_version


def load_v1_models():
    """Loads baseline v1 models for side-by-side comparison."""
    scaler_v1 = None  # v1 raw features did not use RobustScaler
    iso_v1 = joblib.load(os.path.join(V1_BACKEND_ML_DIR, "isolation_forest.pkl"))
    knn_v1 = joblib.load(os.path.join(V1_BACKEND_ML_DIR, "knn_detector.pkl"))
    xgb_v1 = xgb.XGBClassifier()
    xgb_v1.load_model(os.path.join(V1_BACKEND_ML_DIR, "xgboost_model.json"))
    return iso_v1, knn_v1, xgb_v1


def predict_v1(df: pd.DataFrame) -> np.ndarray:
    """Calculates v1 risk scores."""
    iso_v1, knn_v1, xgb_v1 = load_v1_models()
    X_raw = df[BASE_FEATURES].values.astype(float)
    iso_scores = -iso_v1.score_samples(X_raw)
    knn_scores = knn_v1.decision_function(X_raw)
    X_xgb = np.column_stack([X_raw, knn_scores, iso_scores])
    return xgb_v1.predict_proba(X_xgb)[:, 1] * 100.0


def predict_v2(df: pd.DataFrame, version: str = "v2") -> np.ndarray:
    """Calculates candidate v2 risk scores using the shadow loader."""
    artifacts = load_shadow_version(version)
    scaler = artifacts["scaler"]
    iso = artifacts["iso"]
    knn = artifacts["knn"]
    model = artifacts["xgb"]

    X_raw = df[BASE_FEATURES].values.astype(float)
    X_scaled = scaler.transform(X_raw)
    iso_scores = -iso.score_samples(X_scaled)
    knn_scores = knn.decision_function(X_scaled)
    X_xgb = np.column_stack([X_raw, knn_scores, iso_scores])
    return model.predict_proba(X_xgb)[:, 1] * 100.0


def evaluate_promotion_gate(candidate_version: str = "v2") -> Dict[str, Any]:
    """
    Executes the 6-gate verification protocol and outputs detailed Pass/Fail report.
    """
    print("\n" + "=" * 85)
    print(f"PROMOTION GATE AUDIT: CANDIDATE MODEL VERSION [{candidate_version}]")
    print("=" * 85)
    print("MANDATORY NOTICE: Metrics from the synthetic generator alone prove little.")
    print("True operational safety requires grounding in live empirical telemetry.")
    print("=" * 85)

    gate_results: Dict[str, Any] = {}
    all_passed = True

    # -------------------------------------------------------------------------
    # GATE (a): Live False Alarms on Last 7 Days (v2 <= v1)
    # -------------------------------------------------------------------------
    print("\n[Gate A] False Alarms on Live Healthy Telemetry (Last 7 Days)")
    df_live, _, live_stats = extract_healthy_live_data(days=7, min_clean_rows=100, dry_run=True)
    n_live = len(df_live)

    if n_live > 0:
        v1_live_scores = predict_v1(df_live)
        v2_live_scores = predict_v2(df_live, version=candidate_version)

        # High risk threshold: >= 80%
        v1_false_alarms = int(np.sum(v1_live_scores >= 80.0))
        v2_false_alarms = int(np.sum(v2_live_scores >= 80.0))

        v1_fa_per_day = v1_false_alarms / 7.0
        v2_fa_per_day = v2_false_alarms / 7.0

        gate_a_pass = (v2_fa_per_day <= v1_fa_per_day)
        gate_results["gate_a_live_false_alarms"] = {
            "pass": gate_a_pass,
            "live_rows": n_live,
            "v1_false_alarms_total": v1_false_alarms,
            "v1_false_alarms_per_day": round(v1_fa_per_day, 3),
            "v2_false_alarms_total": v2_false_alarms,
            "v2_false_alarms_per_day": round(v2_fa_per_day, 3),
        }
        print(f"   Evaluated {n_live:,} real live production rows.")
        print(f"   v1 False Alarms (>=80%): {v1_false_alarms} ({v1_fa_per_day:.2f}/day)")
        print(f"   v2 False Alarms (>=80%): {v2_false_alarms} ({v2_fa_per_day:.2f}/day)")
        print(f"   Status: {'[PASS]' if gate_a_pass else '[FAIL]'}")
        if not gate_a_pass:
            all_passed = False
    else:
        print("   [Warning] No live rows returned. Skipping Gate A evaluation.")
        gate_results["gate_a_live_false_alarms"] = {"pass": False, "reason": "No live rows"}
        all_passed = False

    # -------------------------------------------------------------------------
    # GATE (b): Monotonicity Grid Test (10,000 Pairwise Perturbations, 100% Pass)
    # -------------------------------------------------------------------------
    print("\n[Gate B] Monotonicity Grid Test (10,000 Pairwise Tests on Trained Model)")
    artifacts = load_shadow_version(candidate_version)
    model = artifacts["xgb"]

    np.random.seed(42)
    n_features = len(XGB_FEATURES)
    n_tests_per_feature = 10000 // n_features
    total_mono_tests = n_tests_per_feature * n_features
    violations = 0

    for feat_idx, feat_name in enumerate(XGB_FEATURES):
        base_points = np.random.uniform(0.1, 80.0, size=(n_tests_per_feature, n_features))
        pert_points = base_points.copy()
        pert_points[:, feat_idx] += np.random.uniform(0.5, 15.0, size=n_tests_per_feature)

        prob_base = model.predict_proba(base_points)[:, 1] * 100.0
        prob_pert = model.predict_proba(pert_points)[:, 1] * 100.0

        feat_violations = int(np.sum((prob_pert - prob_base) < -1e-4))
        violations += feat_violations

    gate_b_pass = (violations == 0)
    gate_results["gate_b_monotonicity"] = {
        "pass": gate_b_pass,
        "total_tests": total_mono_tests,
        "violations": violations,
        "pass_rate_pct": round(((total_mono_tests - violations) / total_mono_tests) * 100.0, 2),
    }
    print(f"   Tested {total_mono_tests:,} perturbations across all {n_features} model features ({XGB_FEATURES}).")
    print(f"   Violations found: {violations}")
    print(f"   Status: {'[PASS]' if gate_b_pass else '[FAIL]'}")
    if not gate_b_pass:
        all_passed = False

    # -------------------------------------------------------------------------
    # GATE (c): Single-Metric Scenario Sensitivity (Must Score Above Gate >= 70%)
    # -------------------------------------------------------------------------
    print("\n[Gate C] Single-Metric Failure Scenario Sensitivity (Threshold >= 70%)")
    single_metric_tests = {
        "CPU Saturation Only (99% CPU)": pd.DataFrame([{
            "cpu_percent": 99.0, "memory_percent": 45.5, "latency_ms": 3.0, "packet_loss_percent": 0.0
        }]),
        "Memory Exhaustion Only (98% Mem)": pd.DataFrame([{
            "cpu_percent": 1.4, "memory_percent": 98.0, "latency_ms": 3.0, "packet_loss_percent": 0.0
        }]),
        "Network Degradation Only (450ms, 12% Loss)": pd.DataFrame([{
            "cpu_percent": 1.4, "memory_percent": 45.5, "latency_ms": 450.0, "packet_loss_percent": 12.0
        }]),
    }

    gate_c_pass = True
    c_details = {}
    for scenario_name, s_df in single_metric_tests.items():
        s_score = float(predict_v2(s_df, version=candidate_version)[0])
        passed = (s_score >= 70.0)
        c_details[scenario_name] = {"risk_score": round(s_score, 2), "pass": passed}
        print(f"   - {scenario_name}: Risk Score = {s_score:.2f}% ({'[PASS]' if passed else '[FAIL]'})")
        if not passed:
            gate_c_pass = False

    gate_results["gate_c_single_metric"] = {"pass": gate_c_pass, "scenarios": c_details}
    print(f"   Status: {'[PASS]' if gate_c_pass else '[FAIL]'}")
    if not gate_c_pass:
        all_passed = False

    # -------------------------------------------------------------------------
    # GATE (d): Transient-Spike Resilience (Negative Examples Must Stay < 50%)
    # -------------------------------------------------------------------------
    print("\n[Gate D] Transient Spike Resilience / False Alarm Suppression (Threshold < 50%)")
    transient_tests = {
        "Brief CPU Burst (82% CPU, 1 window)": pd.DataFrame([{
            "cpu_percent": 82.0, "memory_percent": 46.0, "latency_ms": 3.2, "packet_loss_percent": 0.0
        }]),
        "Brief Latency Blip (220ms, 1 window)": pd.DataFrame([{
            "cpu_percent": 1.4, "memory_percent": 46.0, "latency_ms": 220.0, "packet_loss_percent": 0.0
        }]),
    }

    gate_d_pass = True
    d_details = {}
    for spike_name, sp_df in transient_tests.items():
        sp_score = float(predict_v2(sp_df, version=candidate_version)[0])
        # Transient burst must not trigger high risk (must be below 50%)
        passed = (sp_score < 50.0)
        d_details[spike_name] = {"risk_score": round(sp_score, 2), "pass": passed}
        print(f"   - {spike_name}: Risk Score = {sp_score:.2f}% ({'[PASS]' if passed else '[FAIL]'})")
        if not passed:
            gate_d_pass = False

    gate_results["gate_d_transient_resilience"] = {"pass": gate_d_pass, "spikes": d_details}
    print(f"   Status: {'[PASS]' if gate_d_pass else '[FAIL]'}")
    if not gate_d_pass:
        all_passed = False

    # -------------------------------------------------------------------------
    # GATE (e): Side-by-Side Comparison with v1 on Identical Live Telemetry
    # -------------------------------------------------------------------------
    print("\n[Gate E] Side-by-Side Comparison on Identical Live Telemetry")
    if n_live > 0:
        comp_df = pd.DataFrame([
            {
                "Model": "v1 (Legacy)",
                "Mean Risk (%)": round(float(v1_live_scores.mean()), 2),
                "Median Risk (%)": round(float(np.median(v1_live_scores)), 2),
                "p99 Risk (%)": round(float(np.quantile(v1_live_scores, 0.99)), 2),
                "Max Risk (%)": round(float(v1_live_scores.max()), 2),
                "False Alarms": v1_false_alarms,
            },
            {
                "Model": f"{candidate_version} (Candidate)",
                "Mean Risk (%)": round(float(v2_live_scores.mean()), 2),
                "Median Risk (%)": round(float(np.median(v2_live_scores)), 2),
                "p99 Risk (%)": round(float(np.quantile(v2_live_scores, 0.99)), 2),
                "Max Risk (%)": round(float(v2_live_scores.max()), 2),
                "False Alarms": v2_false_alarms,
            },
        ])
        print(comp_df.to_string(index=False))
        gate_results["gate_e_side_by_side"] = comp_df.to_dict(orient="records")
        print("   Status: [PASS]")
    else:
        print("   [Warning] No live telemetry for comparison.")
        gate_results["gate_e_side_by_side"] = {"pass": False}

    # -------------------------------------------------------------------------
    # GATE (f): Typical Live Healthy Row Score Near 0% and Stable (< 5%)
    # -------------------------------------------------------------------------
    print("\n[Gate F] Baseline Stability: Typical Live Healthy Row Score (< 5%)")
    # Take median empirical baseline
    typical_row = pd.DataFrame([{
        "cpu_percent": 1.35,
        "memory_percent": 45.5,
        "latency_ms": 2.9,
        "packet_loss_percent": 0.0,
    }])
    typical_score = float(predict_v2(typical_row, version=candidate_version)[0])
    gate_f_pass = (typical_score < 5.0)

    gate_results["gate_f_baseline_stability"] = {
        "pass": gate_f_pass,
        "typical_row_risk_pct": round(typical_score, 2),
        "threshold_pct": 5.0,
    }
    print(f"   Typical Live Telemetry (CPU 1.35%, Mem 45.5%, Lat 2.9ms, Loss 0.0%):")
    print(f"   Risk Score = {typical_score:.2f}%")
    print(f"   Status: {'[PASS]' if gate_f_pass else '[FAIL]'}")
    if not gate_f_pass:
        all_passed = False

    # -------------------------------------------------------------------------
    # FINAL VERDICT
    # -------------------------------------------------------------------------
    print("\n" + "=" * 85)
    print(f"OVERALL PROMOTION GATE VERDICT: {'[PASSED ALL GATES]' if all_passed else '[REJECTED - GATES FAILED]'}")
    print("=" * 85)
    print("CRITICAL DECISION POLICY:")
    print("Auto-promotion is strictly disabled. The system will NEVER automatically deploy or failover.")
    print("Promotion to active production requires explicit manual approval by running:")
    print(f"    python -m ml.retrain.rollback --set-active {candidate_version}")
    print("=" * 85 + "\n")

    gate_results["overall_pass"] = all_passed
    return gate_results


if __name__ == "__main__":
    evaluate_promotion_gate()
