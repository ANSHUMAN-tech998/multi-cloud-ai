# Retraining Design Specification: Failure Risk Model v2 (Shadow Mode)

**Document Type:** Technical Design & Architectural Proposal  
**Status:** PROPOSED — PENDING USER APPROVAL (Design Only — Zero Training Executed)  
**Target Model Version:** `xgb_ensemble_v2`  
**Deployment Strategy:** Passive Shadow-Mode Parallel Evaluation  
**Date:** October 2026  

---

## 1. Executive Overview & Problem Context

The $v1$ failure prediction model (`xgb_ensemble_v1`) established an effective multi-stage architecture fusing unsupervised anomaly detectors with an XGBoost classifier. However, our comprehensive system audit revealed fundamental domain shifts and architectural vulnerabilities:
1. **Severe Training Distribution Discrepancy:** The deployed v1 pickles (`knn._fit_X`) were trained on an 80,000-row synthetic matrix where memory had mean **86.64%** ($\pm 11.62\%$) and CPU had mean **38.17%** ($\pm 16.10\%$). In contrast, real live AWS EC2 telemetry runs at CPU mean **1.38%** ($\pm 0.55\%$) and memory mean **45.67%** ($\pm 3.17\%$). Meanwhile, the repository's generator script generates memory around $45\%$.
2. **KNN Unscaled Feature Dominance:** Latency in milliseconds ($50 - 440\text{ ms}$) geometrically dominated packet loss ($0.0\% - 8.6\%$) by $> 50\times$ distance weight.
3. **Data Leakage in v1 Training:** Unsupervised detectors were evaluated in-sample on the same training dataset passed into XGBoost, and random row-level train/test splits leaked temporal autocorrelation across consecutive minutes.
4. **Non-Monotonic Split Pockets:** Tree splits lacked monotonicity constraints, creating edge cases where metric spikes could counter-intuitively lower risk.

This document presents the complete architectural specification for **Model v2 (`xgb_ensemble_v2`)**.

> [!IMPORTANT]
> **Zero Real Failure Ground Truth:** In enterprise cloud environments and this active deployment, **no real hardware or cluster failure events exist** in historical databases. All positive failure labels are synthetically generated from explicit physical failure models. Retraining must be rigorously validated in passive shadow mode before any production role transition.

---

## 2. Training Data Generation Specification

### 2.1 Live-Grounded Baseline Noise Model
The new synthetic data generator (`ml/scripts/generate_v2_training_data.py`) will parameterize healthy normal machine behavior using the exact empirical statistics measured directly from the live AWS RDS telemetry database ($N=1279$ rows over 7 days):

| Telemetry Feature | Live Mean | Live Std | Live Min | Live p1 | Live p50 | Live p99 | Live Max |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **CPU Utilization (%)** | **1.38%** | 0.55% | 0.76% | 0.77% | 1.34% | 2.69% | 8.67% |
| **Memory Utilization (%)** | **45.67%** | 3.17% | 32.16% | 32.44% | 45.43% | 49.26% | 49.55% |
| **Latency (ms)** | **3.44 ms** | 2.13 ms | 2.42 ms | 2.49 ms | 2.93 ms | 8.53 ms | 47.68 ms |
| **Packet Loss (%)** | **0.00%** | 0.00% | 0.00% | 0.00% | 0.00% | 0.00% | 0.00% |

$$\begin{aligned}
\text{CPU}(\%) &\sim \text{Clip}\left(\mathcal{N}(\mu=1.38\%, \sigma=0.55\%), 0.5\%, 15.0\%\right) \\
\text{Memory}(\%) &\sim \text{Clip}\left(\mathcal{N}(\mu=45.67\%, \sigma=3.17\%), 30.0\%, 60.0\%\right) \\
\text{Latency}(\text{ms}) &\sim \text{Clip}\left(\text{LogNormal}(\mu=\ln(3.44), \sigma=0.30), 1.5, 25.0\right) \\
\text{Packet Loss}(\%) &\sim \text{Clip}\left(\text{Exponential}(\lambda=500.0), 0.0\%, 0.10\%\right)
\end{aligned}$$

- **Sampling Granularity:** $1\text{ timestep} = 1\text{ minute}$ (matching CloudWatch and database polling rate).
- **Volume:** 100 simulated virtual machines over 7 days $= 1,008,000$ timesteps.

### 2.2 Injected Degradation & Negative Scenario Matrix
To prevent single-detector dominance and ensure robust multi-metric classification, the dataset will synthesize 5 distinct scenario types:

| Scenario Code | Scenario Type | Telemetry Dynamics | Label Definition (`y`) |
| :--- | :--- | :--- | :--- |
| **S1: Multi-Ramp** | Correlated Failure Ramp | CPU $1.4\% \to 98\%$, Mem $45\% \to 96\%$, Latency $3.4\text{ms} \to 600\text{ms}$, Loss $0\% \to 15\%$ over 30 min | $y=1$ within $15\text{ min}$ pre-failure horizon |
| **S2: CPU-Only** | Compute Saturation | CPU sustained at $>95\%$; Mem, Latency, Loss remain healthy | $y=1$ within $15\text{ min}$ pre-failure horizon |
| **S3: Mem-Only** | Memory Leak / OOM | Memory linearly climbs $45\% \to 98\%$; CPU and Network nominal | $y=1$ within $15\text{ min}$ pre-failure horizon |
| **S4: Net-Degrade** | Network Partition / Congestion | Latency climbs $3.4\text{ms} \to 1200\text{ms}$, Packet Loss $\to 25\%$; CPU/Mem nominal | $y=1$ within $15\text{ min}$ pre-failure horizon |
| **S5: Transient Spike (Negative)** | Brief Non-Failure Burst | CPU spikes to $85\%$ for 2 min then recovers to $1.4\%$; Latency spikes to $60\text{ms}$ for 1 min | $y=0$ (True Negative — MUST NOT trigger alarm) |

```
Scenario S1 (Multi-Metric Ramp):
100% |                                      /--- [FAILURE AT t=30]
     |                                    /
 50% |                             /-----
     |  [Healthy Baseline]  /------
  0% +---------------------+----------------+--------------------> Time
     t=0                  t=15 (Label=1)   t=30

Scenario S5 (Transient Spike - Negative Example):
100% |          /\ (2-minute burst)
 50% |         /  \
     |        /    \
  0% +-------+------+------------------------------------------> Time
     [Label = 0: Must NOT alert or trigger failover]
```

---

## 3. Machine Learning Architecture (v2)

### 3.1 Feature Standardization (`RobustScaler`)
Because outlier detectors are distance- and variance-sensitive, all 4 telemetry features will be normalized using `sklearn.preprocessing.RobustScaler`:
$$x_{\text{scaled}} = \frac{x - \text{median}(X_{\text{healthy}})}{\text{IQR}(X_{\text{healthy}})}$$
- **Why RobustScaler:** Robust to extreme transient spikes; guarantees that packet loss ($0-10\%$) and latency ($3-1000\text{ms}$) receive equal mathematical weighting in KNN Euclidean distance.

### 3.2 Clean-Fitted Anomaly Detectors
- **Fitting Rule:** `IsolationForest` ($n=150$, `contamination=0.01`) and `KNN` ($k=10$, `metric='euclidean'`) will be fitted **strictly on healthy baseline rows only ($y=0$)**.
- **Contamination Leakage Elimination:** Zero failure or ramp rows will be present during detector fitting.
- **Inference Consistency:** At inference time, the exact same `RobustScaler` transformation must be applied to the 4 raw inputs before evaluating the KNN and Isolation Forest detectors.

### 3.3 Out-of-Fold (OOF) XGBoost Training with GroupKFold
To eliminate temporal and incident leakage:
1. Divide dataset into **5 Incident-Grouped Time Blocks** (`GroupKFold` on `machine_id` + `incident_id`).
2. Generate Out-of-Fold anomaly scores ($Score_{\text{iso}}^{\text{OOF}}, Score_{\text{knn}}^{\text{OOF}}$) for training data so XGBoost never trains on detector scores generated by a detector fitted on the same data.
3. Train `XGBClassifier` with:
   - `monotone_constraints = (1, 1, 1, 1, 1, 1)`:
     - CPU: $+1$ (higher CPU $\implies$ non-decreasing risk)
     - Memory: $+1$ (higher Memory $\implies$ non-decreasing risk)
     - Latency: $+1$ (higher Latency $\implies$ non-decreasing risk)
     - Packet Loss: $+1$ (higher Packet Loss $\implies$ non-decreasing risk)
     - KNN Anomaly Score: $+1$ (higher distance $\implies$ non-decreasing risk)
     - ISO Anomaly Score: $+1$ (higher isolation depth $\implies$ non-decreasing risk)
   - `max_depth = 4`, `learning_rate = 0.05`, `n_estimators = 200`, `subsample = 0.8`.
4. **Calibrated Probabilities:** Apply Isotonic Regression / Platt scaling on held-out validation blocks to calibrate raw logits to genuine posterior probabilities.

---

## 4. Comprehensive Evaluation Protocol

> [!CAUTION]
> **Synthetic Holdout Limitation:** High PR-AUC ($>0.95$) or Recall@80 on hold-out data generated by the *same* synthetic formula proves mathematical fit to the generator, but **proves very little about real-world cloud reliability**. True evaluation requires validation against live operational telemetry and adversarial stress tests.

### True Operational Quality Gates

| Evaluation Gate | Target Benchmark | Validation Method |
| :--- | :--- | :--- |
| **1. False Alarm Rate on Live Healthy Baseline** | $< 1.0\text{ false alarms/day}$ | Evaluated across all $N=1279$ recorded healthy live telemetry rows in RDS. |
| **2. Monotonicity Grid Test** | $100.0\%$ monotonic pass rate | Sweeping 10,000 synthetic metric pairs: $\Delta x_i > 0 \implies \Delta \hat{y} \ge 0$. |
| **3. Single-Metric Scenario Sensitivity** | $\ge 90.0\%$ Recall at Failure Peak | Tested on pure CPU-only, pure Mem-only, and pure Net-only failure ramps. |
| **4. Negative Spike Resilience** | $0.0\%$ False Triggers on Spikes | Evaluated on Scenario S5 transient burst patterns (Risk $< 40\%$). |
| **5. Live Shadow Comparison vs v1** | Side-by-side verification | Comparing v1 vs v2 risk scores on identical incoming production rows in shadow mode. |

---

## 5. Shadow-Mode Deployment & Safe Integration Plan

```
                              LIVE TELEMETRY STREAM
                                       |
                     +-----------------+-----------------+
                     |                                   |
                     v                                   v
          +---------------------+             +---------------------+
          |  MODEL PIPELINE v1  |             |  SHADOW PIPELINE v2 |
          | (xgb_ensemble_v1)   |             | (xgb_ensemble_v2)   |
          +---------------------+             +---------------------+
                     |                                   |
                     v                                   v
          +---------------------+             +---------------------+
          | `predictions` Table |             | `predictions_shadow`|
          | (Active System)     |             | (Audit Table Only)  |
          +---------------------+             +---------------------+
                     |                                   |
                     v                                   v
          [ Frontend UI Display ]             [ Telemetry Audit Log ]
          [ Operational Alerts  ]             [ Comparative Eval    ]
```

### 5.1 Artifact Names & Versioning
- Scaler: `backend/app/ml/scaler_v2.pkl`
- Isolation Forest: `backend/app/ml/isolation_forest_v2.pkl`
- KNN Detector: `backend/app/ml/knn_detector_v2.pkl`
- XGBoost Model: `backend/app/ml/xgboost_model_v2.json`
- Probability Calibrator: `backend/app/ml/calibrator_v2.pkl`
- Model Version: `model_version = "xgb_ensemble_v2"`

### 5.2 Passive Shadow-Mode Database Schema
Migration 003 (when approved) will create a non-blocking shadow table:
```sql
CREATE TABLE predictions_shadow (
    id                      BIGSERIAL PRIMARY KEY,
    instance_id             INTEGER NOT NULL REFERENCES instances(id),
    "timestamp"             TIMESTAMPTZ NOT NULL,
    v1_failure_probability  NUMERIC(5,2),
    v2_failure_probability  NUMERIC(5,2),
    v2_risk_level           VARCHAR(20),
    v2_iso_score            NUMERIC(8,4),
    v2_knn_score            NUMERIC(10,4),
    v2_contributions        JSONB,
    created_at              TIMESTAMPTZ DEFAULT now(),
    UNIQUE (instance_id, "timestamp")
);
```

### 5.3 Operational Failover Policy
- **UI Display Isolation:** The user dashboard and alerts will continue displaying strictly `xgb_ensemble_v1` predictions.
- **Failover Policy:** Risk-score-driven failover is a configurable operational option, default **OFF**, that remains disabled until v2 passes multi-day shadow evaluation on live production telemetry alongside deterministic raw-metric safety rules.
- **Demo Mode:** The demo system operates in safe **dry-run** mode, requiring server-side shared secret authorization before any real AWS infrastructure operations can be invoked.

---

## 6. Implementation Steps & Time Estimate

| Step | Task Description | Estimated Time |
| :---: | :--- | :---: |
| **1** | Author `generate_v2_training_data.py` (live baseline $\mu=1.38\%$ CPU, $\mu=45.67\%$ Mem, 5 scenarios, noise model) | 30 mins |
| **2** | Generate 1M-row synthetic training and validation corpus | 15 mins |
| **3** | Author `train_v2_pipeline.py` with `RobustScaler`, OOF GroupKFold, and `monotone_constraints` | 40 mins |
| **4** | Train v2 artifacts and export to `backend/app/ml/*_v2.*` | 15 mins |
| **5** | Run automated evaluation suite (Monotonicity Grid, False Alarm Rate, Single-Metric, Spike Rejection) | 25 mins |
| **6** | Implement `Migration 003` (`predictions_shadow` table) & shadow scoring hook in `scoring.py` | 25 mins |
| **7** | Generate Comparative Validation Report (`docs/v1_vs_v2_model_benchmark.md`) | 20 mins |
| **Total** | **End-to-End Implementation & Shadow Verification** | **~2 hours 50 mins** |

---

## 7. Explicit Decision Checklist for User Approval

Before initiating training, please review and confirm the following design decisions:

1. [ ] **Noise Model Approval:** Confirm the empirical live baseline parameters ($\text{CPU } 1.38\% \pm 0.55\%$, $\text{Memory } 45.67\% \pm 3.17\%$, $\text{Latency } 3.44\text{ms} \pm 2.13\text{ms}$, $\text{Loss } 0.0\%$).
2. [ ] **Scenario Balance:** Confirm the 5 scenarios (Multi-Ramp, CPU-Only, Mem-Only, Net-Degrade, Transient Negative Spike).
3. [ ] **Monotonic Constraints:** Confirm strictly enforcing positive monotonicity ($+1$) on all 6 features.
4. [ ] **Evaluation Gates:** Confirm real operational gates (false alarm rate on live healthy rows, monotonicity grid, single-metric sensitivity, spike rejection).
5. [ ] **Shadow-Mode Isolation:** Confirm that v2 writes exclusively to `predictions_shadow` with zero UI/alert display changes until formally reviewed.
