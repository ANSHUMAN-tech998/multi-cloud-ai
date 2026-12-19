# Continual Retraining Pipeline & Model Governance Guide
**Author:** AI & Systems Engineering Team  
**Scope:** Multi-Cloud Failure-Risk Machine Learning System  
**Audience:** Students, ML Engineers, Technical Evaluators, Viva Examiners

---

## Executive Architecture Overview

In a production cloud infrastructure, failure risk models face a fundamental tension:
1. **The Live Environment Drifts:** OS kernel updates, cloud hypervisor shifts, probe network routing, or app micro-optimizations shift nominal baseline metrics (e.g. CPU, RAM, Latency).
2. **Real Production Failures are Extremely Rare:** High-availability systems rarely fail catastrophically in production. The live database contains virtually zero labeled breakdown events.
3. **Data Poisoning Risk:** If a model continuously ingests raw live telemetry without filtering, a slow creeping memory leak or network partition degradation would be consumed as "normal behavior", blindfolding the anomaly detectors and risk classifier to developing outages.

To resolve this, we designed a **Versioned, Shadow-First Continual Retraining Pipeline** (`ml/retrain/`).

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                LIVE TELEMETRY STREAM                                   │
│                 (CPU: ~1.35%, Memory: ~46.2%, Latency: ~3.0ms, Loss: 0.0%)             │
└──────────────────────────────────────────┬─────────────────────────────────────────────┘
                                           │
                                           ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ STEP 1: SAFETY EXTRACTION & FILTERING (data_extractor.py)                             │
│ - Exclude Imputed & Missing Probe Readings (NULL packet_loss)                          │
│ - Exclude Incident Proximity (Any row within +/- 30 min of risk >= 50, Alert, Probe Fail)│
│ - Exclude Robust MAD Outliers (|x - Median| > 6 * MAD per feature)                    │
│ - Safety Refusal: Refuses to train if clean rows < min_clean_rows (Default: 2,000)     │
└──────────────────────────────────────────┬─────────────────────────────────────────────┘
                                           │ Empirical Clean Baseline Stats
                                           ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ STEP 2: EMPIRICALLY-GROUNDED SYNTHETIC SCENARIOS (scenario_generator.py)              │
│ - Baseline & noise scale derived from Step 1 measurements (NO TYPED NUMBERS)           │
│ - 5 Scenarios: S1 Multi-Ramp, S2 CPU, S3 Memory, S4 Network, S5 Transient Spikes       │
│ - Label: 1 if failure within 15 minutes; 0 for nominal baseline & transient blips     │
│ - Marked everywhere: is_synthetic = True, data_source = 'synthetic_grounded_in_live'  │
└──────────────────────────────────────────┬─────────────────────────────────────────────┘
                                           │
                                           ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ STEP 3: UNSUPERVISED ANOMALY DETECTORS (detector_trainer.py)                           │
│ - RobustScaler fit on healthy rows only                                                │
│ - Isolation Forest (scikit-learn 1.6.1 pinned) & PyOD KNN fit on healthy rows only     │
│ - Monotonicity: Higher Anomaly Score = More Anomalous                                  │
└──────────────────────────────────────────┬─────────────────────────────────────────────┘
                                           │ Out-of-Fold Scores (GroupKFold by Incident)
                                           ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ STEP 4: MONOTONIC XGBOOST CLASSIFIER (model_trainer.py)                                │
│ - 6 Features: [CPU, Mem, Latency, Loss, KNN_score, ISO_score]                          │
│ - Monotone Constraints: (+1, +1, +1, +1, +1, +1) (Risk cannot decrease as metrics rise)│
│ - Calibrated probabilities on held-out incident blocks                                 │
└──────────────────────────────────────────┬─────────────────────────────────────────────┘
                                           │
                                           ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ STEP 5: IMMUTABLE VERSIONING & CRYPTOGRAPHIC MANIFEST (versioning.py)                  │
│ - Saved to ml/models/vN/ (Never overwrites previous versions)                          │
│ - manifest.json with SHA-256 hashes of every artifact, date, row counts, exclusions    │
└──────────────────────────────────────────┬─────────────────────────────────────────────┘
                                           │
                                           ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ STEP 6: SHADOW MODE SCORING (shadow.py)                                                │
│ - v2 scores written to (v2_risk_score, model_version_shadow) in parallel               │
│ - UI remains on v1; Failover decisions strictly isolated from v2                       │
└──────────────────────────────────────────┬─────────────────────────────────────────────┘
                                           │
                     ┌─────────────────────┴──────────────────────┐
                     ▼                                            ▼
┌──────────────────────────────────────────┐ ┌──────────────────────────────────────────┐
│ STEP 7: PROMOTION GATE (promotion_gate.py│ │ STEP 8: TELEMETRY DRIFT MONITOR          │
│ - Gate A: Live False Alarms v2 <= v1     │ │          (drift_monitor.py)              │
│ - Gate B: Monotonicity Grid (10,000 pts) │ │ - Per-feature Z-shift & Std Ratio        │
│ - Gate C: Single-Metric Sensitivity      │ │ - Population Stability Index (PSI)       │
│ - Gate D: Transient Spike Suppression    │ │ - Daily reports in ml/reports/           │
│ - Gate E: Side-by-Side Live Comparison   │ │ - Triggers scheduled retraining if PSI>=0.2│
│ - Gate F: Baseline Stability (< 5%)      │ └──────────────────────────────────────────┘
│ - MANUAL APPROVAL REQUIRED (No Auto-Prom)│
└──────────────────────────────────────────┘
```

---

## 1. Why Not Reinforcement Learning (RL)?

A common question asked by graduate students and exam panels is:  
*"Why train an ensemble of anomaly detectors and XGBoost on filtered telemetry rather than deploying a Reinforcement Learning (RL) agent that continuously learns an optimal policy?"*

Reinforcement Learning is **fundamentally disqualified** for this problem domain due to four operational realities:

| RL Requirement | Production Multi-Cloud Reality | Consequence if RL is Attempted |
| :--- | :--- | :--- |
| **1. Explicit Reward Signal** | High-availability infrastructure experiences 99.99% nominal execution. A reward signal would be zero or constant for months. | The agent receives sparse or non-existent rewards, leading to catastrophic value function divergence or gradient vanishing. |
| **2. Real Failure Examples for Exploration** | Production cannot tolerate exploratory trial-and-error failures. We cannot intentionally crash live RDS databases or saturate network links to let an agent "explore". | Exploration in production violates operational SLAs and risks catastrophic data loss. |
| **3. Reversible Actions with Measurable Outcomes** | The action space is infrastructure migration (provisioning replica, cutover, DNS redirect). A migration carries heavy egress cost, transient network pauses, and replication risks. | If an RL agent triggers exploratory migrations to test policy gradients, it induces self-inflicted downtime. |
| **4. Stationary Markov Decision Process (MDP)** | Cloud network paths, noisy neighbor tenants, and hypervisor scheduling introduce non-Markovian dynamics. | The state transitions are non-stationary; without closed-loop environmental feedback, RL policies destabilize. |

**Conclusion:** Failure risk prediction is a **probabilistic early-warning regression/classification problem**, not an autonomous control policy. We need bounded, monotonic, verifiable risk scoring where every prediction can be decomposed into additive contributions (via TreeSHAP) and verified before any action is taken.

---

## 2. What "Continual Retraining" Means Here

Continual retraining in this system is **NOT** unconstrained online learning (such as streaming stochastic gradient descent). Unconstrained online learning is dangerous in production because a single adversarial attack or an undetected multi-hour degradation would instantly shift the model's weights.

In this architecture, **Continual Retraining means a Versioned, Cadenced, Shadow-First Closed Loop**:
1. **Empirical Calibration:** Baseline healthy distributions are continuously updated from recent uncorrupted production data (e.g. 14-day rolling window).
2. **Synthetic Boundary Generation:** Because true failures are rare, failure boundaries are synthesized using the measured live variance and correlation structure.
3. **Out-of-Fold Assembly:** Detectors and classifiers are retrained in isolated folds to eliminate data leakage.
4. **Immutable Versioning:** Artifacts are written to a new directory (`ml/models/vN/`) with cryptographic SHA-256 signatures. Previous versions are preserved permanently.
5. **Shadow Deployment:** The retrained model runs in shadow mode, scoring alongside v1 without influencing user interfaces or failover actions.
6. **Promotion by Gate:** The model is evaluated against 6 rigorous operational gates. Only human operators can execute the promotion command.

---

## 3. Data Governance: What Goes In and Why Incident Rows are Excluded

### Input Data Specification
- **Window:** Default last 14 days (minimum 7 days).
- **Required Columns:** `timestamp`, `cpu_utilization`, `memory_utilization`, `latency_ms`, `packet_loss_percent`.
- **Measurement Integrity:** Rows with NULL `packet_loss_percent` or marked `is_imputed = True` are filtered out. Only true physical probe measurements are ingested.

### Why Incident Proximity Rows are Strictly Excluded
A developing failure does not happen instantaneously; it typically exhibits a 15–30 minute degradation phase (subtle CPU creep, minor lock contention, slight bufferbloat, or thread pool exhaustion).

If the retraining pipeline simply pulled "all data between $T_0$ and $T_1$":
- The 30 minutes of telemetry leading up to a recorded high-risk event (risk score $\ge 50\%$), an alert, or a latency probe failure would be treated as "healthy normal data".
- The unsupervised anomaly detectors (`IsolationForest`, `KNN`) would absorb these degraded vectors into their nominal training cluster.
- Over successive retrain cycles, the model would become **numb to developing failures**, shifting the anomaly boundary outwards until true failures are classified as normal.

**Exclusion Rules Implemented in `ml/retrain/data_extractor.py`:**
1. **Incident Buffer:** Excludes any row within $\pm 30\text{ minutes}$ of:
   - Any prediction with `failure_probability >= 50.0%` or `risk_level IN ('high', 'critical')`.
   - Any alert recorded in the `alerts` table.
   - Any latency probe failure (`latency_ms IS NULL` or probe error).
2. **Robust Statistical Bounds:** Excludes rows beyond:
   $$\text{Lower} = \text{Median} - 6 \times \text{MAD}, \quad \text{Upper} = \text{Median} + 6 \times \text{MAD}$$
   where $\text{MAD} = \text{Median}(|x - \text{Median}(x)|)$. Unlike standard deviation ($\sigma$), the median absolute deviation is impervious to extreme outlier contamination.
3. **Safety Refusal Gate:** If fewer than 2,000 clean rows remain after exclusions, the pipeline **refuses to train** (`InsufficientCleanDataError`), preventing training on sparse samples.

---

## 4. Shadow Mode and the Promotion Gate

### Shadow Mode Mechanics
When Model v2 is created, it is deployed in **Shadow Mode** (`ml/retrain/shadow.py`):
- As incoming metrics are ingested by the scoring pipeline (`backend/app/services/scoring.py`), Model v1 calculates the primary risk score (`failure_probability`, `risk_level`).
- Model v2 scores the identical metrics row and populates shadow columns:
  - `v2_risk_score` (Numeric 0.00 – 100.00)
  - `model_version_shadow` ("v2")
- **Isolation Guarantee:** 
  - Frontend dashboard routes (`/api/predictions/latest`) serve v1 scores.
  - Failover triggers (`migration_trigger.py`) read only v1 `failure_probability`.
  - v2 is completely decoupled from operational automation.

### Promotion Gate Verification Suite
Before any model version can be considered for production, it must pass all 6 checks in `ml/retrain/promotion_gate.py`:

```
Gate A: Live False Alarm Audit
        v2 False Alarms/Day <= v1 False Alarms/Day on last 7 days of live telemetry.

Gate B: Monotonicity Grid Test
        10,000 pairwise perturbation tests across all 6 model features.
        Zero violations tolerated (100% pass required).

Gate C: Single-Metric Failure Sensitivity
        Pure compute (99% CPU), pure memory leak (98% Mem), and pure network degradation
        (450ms, 12% loss) must each score >= 70% risk.

Gate D: Transient Spike Resilience (False Alarm Suppression)
        Brief bursts (82% CPU or 220ms latency recovering in <= 3 windows) must stay < 50% risk.

Gate E: Side-by-Side Live Telemetry Comparison
        Comparative distribution audit (Mean, Median, p99, Max) on identical live rows.

Gate F: Baseline Stability
        Typical live healthy telemetry (1.35% CPU, 45.5% Mem, 2.9ms Latency, 0.0% Loss)
        must yield risk score < 5.0% and remain stable.
```

**Human-in-the-Loop Gatekeeper:**  
Even if all 6 gates pass, the promotion gate **never automatically promotes**. The script outputs an audit report and requires explicit manual operator invocation:
```bash
python -m ml.retrain.rollback --set-active v2
```

---

## 5. Drift Monitoring & Rollback Protocols

### Daily Drift Monitor (`ml/retrain/drift_monitor.py`)
Run daily via cron or scheduled task:
```bash
python -m ml.retrain.drift_monitor
```
1. Calculates standardized mean shift:
   $$Z_{\text{shift}} = \frac{\mu_{\text{current}} - \mu_{\text{baseline}}}{\sigma_{\text{baseline}}}$$
2. Calculates standard deviation ratio:
   $$R_{\sigma} = \frac{\sigma_{\text{current}}}{\sigma_{\text{baseline}}}$$
3. Calculates Population Stability Index (PSI) over 10 quantile bins:
   $$\text{PSI} = \sum_{i=1}^{10} (A_i - E_i) \times \ln\left(\frac{A_i}{E_i}\right)$$
   - $\text{PSI} < 0.10$: Stable (No drift)
   - $0.10 \le \text{PSI} < 0.20$: Moderate shift (Watchlist)
   - $\text{PSI} \ge 0.20$: Significant drift (Generates system warning and recommends retraining)
4. Persists reports to `ml/reports/drift_report_<YYYY-MM-DD>.json`.

### Rollback Controller (`ml/retrain/rollback.py`)
If a newly promoted model displays unexpected behavior in production, operators can roll back in a single deterministic command:

```bash
# Roll back to v1 immediately
python -m ml.retrain.rollback --to v1

# Inspect current active model status
python -m ml.retrain.rollback --status

# Environment variable emergency override (instant precedence)
export MODEL_VERSION=v1
```

The rollback controller updates `ml/config/model_config.json` atomically and records the timestamp, user, and previous version for compliance auditability.

---

## 6. Safety Constraints Checklist

| Constraint | Enforcement Mechanism |
| :--- | :--- |
| **No AWS Write Commands** | Database connection uses read-only queries (`SELECT ...`). Zero DDL (`ALTER TABLE`, `DROP`, `CREATE`) or DML (`INSERT`, `UPDATE`, `DELETE`) is executed against AWS RDS. |
| **Preserve Legacy v1 Files** | `backend/app/ml/` files (`xgboost_model.json`, `isolation_forest.pkl`, `knn_detector.pkl`) are strictly read-only and never overwritten. |
| **No Automated Deployment / Failover** | Model promotion requires manual execution of `ml.retrain.rollback --set-active vN`. |
| **No Simulated / Imputed Ingestion** | Step 1 data extractor drops rows with NULL probe metrics or `is_imputed = True`. |
| **Isolation from Cron Scorer** | Retraining is standalone and decoupled from the per-minute metrics polling loop. |
| **Zero Migration Route Touching** | `/api/migrations` code and routes are untouched. |

---

## 7. Examiner / Viva Q&A (8 Critical Questions)

### Q1: Why can't we train the XGBoost model exclusively on live production data?
**Answer:** Real production systems have high availability (99.99%+), meaning almost 100% of live data rows represent nominal healthy telemetry (CPU ~1.35%, Memory ~46.2%, Latency ~3.0ms, Packet Loss 0.0%). There are virtually no real failure events in the production database. If we trained a supervised classifier solely on live rows, it would have zero positive labels (no failure examples), resulting in a degenerate model unable to recognize degradation. Therefore, we use live data to calibrate the healthy baseline and noise scale, and ground synthetic degradation scenarios in those exact empirical measurements.

---

### Q2: Why are rows within 30 minutes of an alert or high-risk score excluded from retraining?
**Answer:** Failures are preceded by gradual degradation (memory leaks, thread pool exhaustion, bufferbloat). If rows in the 30 minutes preceding an incident are included in the healthy training set, the unsupervised anomaly detectors (`IsolationForest`, `KNN`) will learn that high memory or elevated latency is "normal". Over time, this causes **concept drift blind spots** where the model's decision boundary expands outward, failing to detect future incidents. Excluding a $\pm 30\text{-minute}$ window prevents the model from normalizing pre-failure degradation.

---

### Q3: Why use Median Absolute Deviation (MAD) instead of Standard Deviation ($\sigma$) for outlier detection?
**Answer:** Standard deviation ($\sigma$) and mean ($\mu$) are heavily influenced by extreme outliers. In a sample of 1,000 points where 5 points have 500ms latency, the sample mean and standard deviation inflate drastically. This creates a masking effect where true anomalies fail the $3\sigma$ test. The median and MAD ($\text{median}(|x - \text{median}(x)|)$) are robust statistical estimators with a 50% breakdown point, ensuring that extreme outliers do not distort the rejection boundaries.

---

### Q4: What are Monotone Constraints in XGBoost and why are they critical for infrastructure risk?
**Answer:** Monotone constraints enforce that the model's prediction must be a non-decreasing function of specific input features ($\frac{\partial \hat{y}}{\partial x_i} \ge 0$). In unconstrained tree ensembles, complex interactions or local data sparsity can cause counter-intuitive predictions—for instance, increasing CPU from 90% to 92% might accidentally split into a leaf with lower estimated risk. In infrastructure reliability, it is unacceptable for higher resource exhaustion or higher anomaly scores to reduce failure risk. Setting `monotone_constraints=(1, 1, 1, 1, 1, 1)` mathematically guarantees non-decreasing risk curves across all 6 features.

---

### Q5: Why must anomaly detectors be fitted strictly on healthy rows rather than the entire dataset?
**Answer:** Unsupervised anomaly detectors (`IsolationForest`, `KNN`) define what constitutes "normal" behavior based on the density and distribution of their training set. If failure rows (or degraded synthetic rows) are included in the training set of `IsolationForest` or `KNN`, the detectors will treat those high-latency, high-loss states as normal density clusters. By fitting exclusively on verified clean rows, the detectors guarantee that any departure from nominal baseline results in a high anomaly score.

---

### Q6: How does out-of-fold scoring prevent target leakage between the detectors and XGBoost?
**Answer:** If `IsolationForest` and `KNN` are fit on the full dataset and their scores are immediately passed to XGBoost on that same dataset, XGBoost learns on "in-sample" detector scores that are unrealistically well-separated. When deployed on unseen live data, the detectors produce higher variance, causing XGBoost to misestimate risk. By using `GroupKFold` split by incident/machine, detectors fit on fold $A$ score fold $B$. XGBoost trains on out-of-fold validation scores, accurately reflecting inference-time generalization.

---

### Q7: Why is shadow mode required before promoting a new model version?
**Answer:** Offline validation metrics (ROC-AUC, Brier score) on synthetic datasets prove very little about live production stability. A retrained model might achieve 0.99 AUC on synthetic test sets yet trigger dozens of false alarms per day when exposed to subtle live telemetric noise or micro-bursts. Shadow mode allows the candidate model to score real live telemetry side-by-side with v1 over a 7-day period without affecting production alerts, dashboards, or failover logic, proving operational stability before cutover.

---

### Q8: What is the Population Stability Index (PSI) and how does it trigger retraining?
**Answer:** PSI is a metric that quantifies the difference between two probability distributions over binned intervals:
$$\text{PSI} = \sum_{i=1}^{k} (A_i - E_i) \times \ln\left(\frac{A_i}{E_i}\right)$$
where $E_i$ is the expected fraction of samples in bin $i$ during model training, and $A_i$ is the actual fraction in recent live telemetry.  
- $\text{PSI} < 0.10$: Telemetry distribution has not changed; model is valid.  
- $0.10 \le \text{PSI} < 0.20$: Moderate drift; warning logged.  
- $\text{PSI} \ge 0.20$: Significant distribution drift (e.g. baseline CPU shifted from 1.35% to 8.0% due to application architecture change).  
When $\text{PSI} \ge 0.20$, the system generates a warning and recommends triggering the retraining pipeline to re-calibrate healthy baselines.
