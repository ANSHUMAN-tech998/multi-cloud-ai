# AI Failure Risk Scoring: Architecture, Formulas, Audit Findings & Examiner Viva Guide

**Project:** AI-Powered Multi-Cloud Management and Optimization System (`Multi-Cloud-AI`)  
**Target Audience:** Engineering Students, Faculty Reviewers, and Viva Examiners  
**Version:** Model Pipeline `xgb_ensemble_v1` (Detail Audit & Explainability Edition)  
**Date:** October 2026  

---

## 1. Executive Summary & Problem Statement

In enterprise multi-cloud architectures (AWS, GCP, Azure), cloud workloads suffer from sudden degradations, memory exhaustion, network partition anomalies, and cross-region latency spikes. Standard threshold alerts (e.g., `CPU > 80%`) produce excessive false alarms because transient spikes frequently recover without human intervention, while subtle multi-metric degradations (e.g., gradual memory leaks accompanied by packet loss) go unnoticed until an unrecoverable outage occurs.

The **Multi-Cloud-AI Failure Prediction Engine** implements an ensemble machine learning pipeline that fuses unsupervised anomaly detection with supervised gradient-boosted decision trees. It evaluates live system telemetry every minute to compute a continuous **Failure Risk Score ($0.00\% - 100.0\%$)** that drives autonomous failover decisions and operational alert generation.

```
+-----------------------------------------------------------------------------------+
|                            LIVE TELEMETRY VECTOR                                  |
|   x = [ CPU (%), Memory (%), Network Latency (ms), Packet Loss (%) ]              |
+-----------------------------------------------------------------------------------+
                                   |
         +-------------------------+-------------------------+
         |                                                   |
         v                                                   v
+-----------------------------+             +-----------------------------+
|    ISOLATION FOREST (PyOD)  |             |      KNN DETECTOR (PyOD)    |
| Unsupervised Tree Partition |             |  Euclidean Distance to kNN  |
|   iso_anomaly_score in R    |             |    knn_anomaly_score in R   |
+-----------------------------+             +-----------------------------+
         |                                                   |
         +-------------------------+-------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------------------+
|                        FUSED 6-DIMENSIONAL FEATURE VECTOR                         |
|   X_fused = [ CPU, Memory, Latency, Loss, knn_anomaly_score, iso_anomaly_score ]  |
+-----------------------------------------------------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------------------+
|                             XGBOOST CLASSIFIER                                    |
|   Log-Odds Tree Ensemble Fusing Anomaly Densities & Raw Utilization               |
+-----------------------------------------------------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------------------+
|                          FAILURE RISK SCORE (0.00% - 100.0%)                      |
|   Decision Gate: >= 80.00% triggers Cross-Region Autonomous Failover Advisory     |
|   SHAP pred_contribs: Exact Log-Odds Feature Explainability Bars                  |
+-----------------------------------------------------------------------------------+
```

---

## 2. Mathematical Formulations & Exact Score Definitions

### 2.1 Unsupervised Isolation Forest Anomaly Score
- **Algorithm:** Isolation Forest (`pyod.models.iforest.IForest` / scikit-learn).
- **Core Principle:** Anomalous telemetry vectors require fewer random hyper-plane splits to isolate in a binary tree than normal in-distribution points.
- **Formula:**
  $$\text{Score}_{\text{raw}}(x) = - \text{score\_samples}(x) = - \left( - 2^{-\frac{E(h(x))}{c(n)}} \right) = 2^{-\frac{E(h(x))}{c(n)}}$$
  Where $h(x)$ is the path length (number of edges traversed) to isolate vector $x$, $E(h(x))$ is the expected path length across 100 isolation trees, and $c(n)$ is the average path length of unsuccessful searches in a Binary Search Tree constructed over $n$ samples:
  $$c(n) = 2 \left( \ln(n - 1) + 0.5772156649 \right) - \frac{2(n - 1)}{n}$$
- **Score Range & Direction:** Continuous positive float ($\sim 0.50$ to $0.85$). **Higher score indicates higher anomaly magnitude.**
- **Training Cutoff:** `IF offset = 0.6547`. In the synthetic training set, vectors with score $> 0.6547$ were flagged as outliers.

### 2.2 Unsupervised K-Nearest Neighbors (KNN) Anomaly Score
- **Algorithm:** $k$-Nearest Neighbors Outlier Detector (`pyod.models.knn.KNN`).
- **Core Principle:** Measures how isolated a telemetry point is from its $k$ nearest neighbors ($k=5$) in Euclidean space.
- **Formula:**
  $$\text{Score}_{\text{knn}}(x) = \text{decision\_function}(x) = D_k(x) = \| x - \text{NN}_k(x) \|_2 = \sqrt{\sum_{j=1}^4 (x_j - \text{NN}_{k,j})^2}$$
- **Score Range & Direction:** Continuous non-negative distance ($0.0$ to $\infty$). **Higher distance indicates greater isolation from normal reference clusters.**
- **Training Cutoff:** `KNN threshold = 13.42`. Points with Euclidean distance $> 13.42$ were considered outliers in synthetic training.

### 2.3 XGBoost Feature Fusion & Failure Probability
- **Algorithm:** Extreme Gradient Boosting Binary Classifier (`xgboost.XGBClassifier`).
- **Input Vector (6 Dimensions):**
  $$X = \left[ \text{CPU}(\%), \text{Memory}(\%), \text{Latency}(\text{ms}), \text{PacketLoss}(\%), \text{Score}_{\text{knn}}, \text{Score}_{\text{iso}} \right]$$
- **Inference Formula:**
  $$\hat{y} = \sigma \left( \sum_{m=1}^M f_m(X) \right) = \frac{1}{1 + e^{- \sum_{m=1}^M f_m(X)}}$$
  $$\text{Failure Risk Percentage} = 100 \times \hat{y}$$
- **Exact SHAP Feature Contributions (`pred_contribs=True`):**
  XGBoost tree SHAP decomposes the total margin log-odds into exact additive feature attributions:
  $$\text{Margin}(X) = \sum_{m=1}^M f_m(X) = \phi_0 + \sum_{i=1}^6 \phi_i(X)$$
  $$\text{where } \phi_0 = \text{bias (base margin)}, \quad \phi_i = \text{SHAP contribution of feature } i$$

---

## 3. Training Data & Leakage Analysis

### 3.1 Synthetic Generator Parameters (`ml/scripts/synthetic_cloud_data_generator.py`)
The $v1$ model artifacts were trained on synthetic time-series data generated to simulate multi-cloud telemetry:
- **Baseline Healthy Statistics (Synthetic):**
  - CPU Utilization: $\mathcal{N}(\mu=40.0\%, \sigma=8.0\%)$, clipped to $[5\%, 70\%]$
  - Memory Utilization: $\mathcal{N}(\mu=45.0\%, \sigma=10.0\%)$, clipped to $[5\%, 75\%]$
  - Network Latency: $\mathcal{N}(\mu=50.0\text{ ms}, \sigma=10.0\text{ ms})$, clipped to $[10, 100\text{ ms}]$
  - Packet Loss: $\mathcal{N}(\mu=0.20\%, \sigma=0.15\%)$, clipped to $[0\%, 1\%]$
- **Injected Failure Ramp:**
  - Ramp duration: 30 minutes.
  - Linear metric degradation: $\text{CPU} \to 96\%$, $\text{Memory} \to 92\%$, $\text{Latency} \to 400\text{ ms}$, $\text{Packet Loss} \to 8.0\%$.
  - Target label: `failure_within_horizon = 1` for rows within 15 minutes before the terminal failure point.

### 3.2 Data Leakage in v1
1. **Contamination Leakage:** The unsupervised detectors (`IsolationForest` and `KNN`) were fitted on the entire dataset containing injected failure ramps without filtering out anomalous time windows.
2. **Time-Series Horizon Leakage:** Supervised training used random row-level train/test splits rather than time-blocked or machine-grouped cross-validation, allowing neighboring minutes from the same degradation ramp to appear in both training and validation sets.

---

## 4. Audit Findings & Empirical Vulnerabilities

| Finding | Description | Real-World Impact |
| :--- | :--- | :--- |
| **1. Training Provenance & Distribution Shift** | The deployed models in `backend/app/ml/` were trained on an 80,000-row synthetic matrix where memory had mean **86.64%** ($\pm 11.62\%$) and CPU had mean **38.17%** ($\pm 16.10\%$). In contrast, real live AWS EC2 telemetry (measured over 7 days, $N=1279$) runs at CPU mean **1.38%** ($\pm 0.55\%$) and memory mean **45.67%** ($\pm 3.17\%$). Meanwhile, the repository's `synthetic_cloud_data_generator (1).py` generates memory at $\sim 45.05\%$. | The deployed models were trained on a dataset with higher memory baseline than live data, causing live healthy points to sit far away from the training center. |
| **2. KNN Score Shift vs. Training Cutoff** | Deployed PyOD KNN ($k=20$, method=`largest`, unscaled Euclidean distance) evaluated on live healthy telemetry ($CPU \approx 1.38\%$, $Mem \approx 45.67\%$, $Lat \approx 3.44\text{ ms}$, $Loss = 0.0\%$) produces a distance score of **$\approx 33.26 - 34.05$**, far above the model's synthetic training threshold of **13.42**. | If evaluated strictly against the training cutoff ($13.42$), live healthy data would be misdiagnosed as an anomaly. Live calibration is mandatory. |
| **3. In-Sample Training Leakage in v1** | Unsupervised detector anomaly scores (`iso_anomaly_score` and `knn_anomaly_score`) were computed **in-sample** on the exact same dataset used to train the XGBoost classifier without out-of-fold cross-validation. | The classifier learned overconfident split boundaries on in-sample detector outputs. |
| **4. Dominance of Isolation Forest** | TreeSHAP `pred_contribs` decomposition reveals that `iso_anomaly_score` accounts for $> 65\%$ of XGBoost decision tree gain in v1 (SHAP contribution $+2.15$ on baseline), while raw metric contributions are negative. | The model acts primarily as an isolation-forest re-scaler rather than a balanced multi-metric classifier. |
| **5. Non-Monotonicity in v1 Trees** | Without monotonicity constraints (`monotone_constraints`), unconstrained decision trees can create split inversions where increasing CPU by $1\%$ or latency by $5\text{ms}$ slightly *lowers* the risk score. | Unpredictable threshold jitter around the 80% decision gate. |
| **6. KNN Lack of Feature Scaling** | PyOD KNN was trained on raw unscaled features where raw latency in ms ($50 - 440$) geometrically dominated packet loss ($0.0\% - 8.6\%$) by $> 50\times$ distance weight. | Network packet loss had negligible geometric impact on the unscaled KNN distance metric. |

---

## 5. Live Calibration vs. Training Cutoff Dual-Badge Resolution

To ensure 100% honesty in reporting and zero simulation masking:
1. **Live Calibrated Band:** Computed from empirical live healthy rows in AWS RDS ($N=630$ live samples via `calibrate_detectors.py`) and labelled:  
   - Isolation Forest: `relative to this system's live baseline: 0.680 - 0.697` (Mean: 0.696, Std: 0.009).
   - PyOD KNN: `relative to this system's live baseline: 30.58 - 34.33` (Mean: 33.45, Std: 2.57).
2. **Training Cutoff Disclosure:** Explicitly visible on the UI:  
   - Isolation Forest: `detector training cutoff: offset -0.6547` (Live score ~0.697 sits near training offset).
   - PyOD KNN: `detector training cutoff: threshold 13.42` (Live baseline 33.45 sits above training cutoff due to distribution shift).

---

## 6. Eight Examiner Viva Questions & Detailed Answers

### Q1: Why did you design a hybrid unsupervised + supervised ensemble rather than a single supervised model?
> **Answer:** In cloud infrastructure operations, real production failures are rare and novel (zero-day anomalies, unexpected resource deadlocks). A pure supervised classifier can only detect failure signatures it has seen during training. Unsupervised detectors (`IsolationForest` and `KNN`) provide generalized outlier density scores that screen for unexpected deviations, while the supervised `XGBoost` model learns the non-linear interaction rules between raw metrics and anomaly scores.

### Q2: How does the Isolation Forest score mathematical derivation work?
> **Answer:** For a dataset of $n$ instances, the average path length $h(x)$ across $t=100$ isolation trees is normalized by the average unsuccessful search path length in a Binary Search Tree:
> $$c(n) = 2 \ln(n - 1) + 0.5772156649 - \frac{2(n - 1)}{n}$$
> The raw anomaly score is $s(x, n) = 2^{-\frac{E(h(x))}{c(n)}}$. In scikit-learn, `decision_function(x) = score_samples(x) - offset_`, where `offset_ = -0.6547`. The system logs `-score_samples(x)` ($\approx 0.697$ on live healthy telemetry), where higher values denote deeper isolation.

### Q3: What is the PyOD KNN anomaly metric and how was it configured?
> **Answer:** The deployed PyOD KNN uses $k=20$, method=`largest`, and Euclidean distance ($L_2$ norm) over raw unscaled features. For each query point $x$, it computes the distance to its 20th nearest neighbor in the 80,000-row training matrix. Because the training matrix had memory centered at $86.64\%$, live healthy telemetry (memory $\approx 45.67\%$) sits at Euclidean distance $d_{20} \approx 33.45$, above the training threshold of $13.42$.

### Q4: What distribution shifts were discovered between the deployed model training data and the live AWS system?
> **Answer:** 
> 1. **Live System Telemetry:** Measured over 7 days ($N=1279$ rows), the real AWS EC2 instance runs at CPU mean $1.38\% \pm 0.55\%$, Memory mean $45.67\% \pm 3.17\%$, Latency mean $3.44\text{ ms} \pm 2.13\text{ ms}$, and Packet loss $0.00\%$.
> 2. **Deployed Model Pickles (`knn._fit_X`):** Trained on a synthetic dataset with Memory mean $86.64\% \pm 11.62\%$ and CPU mean $38.17\% \pm 16.10\%$.
> 3. **Repo Generator Script:** Generated synthetic data with Memory mean $45.05\%$ and CPU mean $40.14\%$.  
> This discrepancy proves the deployed v1 models were trained on an earlier, distinct dataset version, necessitating dual-line calibration disclosures in the UI.

### Q5: What is monotonic risk scoring and why is it critical for autonomous cloud operations?
> **Answer:** Monotonicity means that as any negative operational signal increases (higher CPU, higher memory, higher latency, higher packet loss, or higher anomaly score), the resulting failure risk score must be non-decreasing:
> $$\frac{\partial \, \text{Risk}}{\partial \, x_i} \ge 0, \quad \forall i \in \{ \text{CPU}, \text{Mem}, \text{Lat}, \text{Loss}, \text{KNN}, \text{IF} \}$$
> In unconstrained tree ensembles, random splits can create non-monotonic pockets where risk counter-intuitively drops when latency spikes. Enforcing monotonic constraints in XGBoost (`monotone_constraints = (1, 1, 1, 1, 1, 1)`) guarantees deterministic, trustworthy behavior.

### Q6: How does XGBoost `pred_contribs=True` calculate feature explainability?
> **Answer:** XGBoost's `pred_contribs` implements TreeSHAP (Tree-based Shapley Additive Explanations). It calculates the exact marginal contribution $\phi_i$ of each feature to the model's margin output (log-odds) relative to the expected dataset value. The sum of all 6 feature contributions plus the bias term $\phi_0$ exactly equals the total logit margin:
> $$\text{Margin}(x) = \phi_0 + \sum_{i=1}^{6} \phi_i(x), \quad P(\text{Failure}) = \frac{1}{1 + e^{-\text{Margin}(x)}}$$
> This provides exact, mathematically verifiable contribution bars without approximations.

### Q7: What data leakage was present in v1, and how does v2 resolve it?
> **Answer:** In v1, unsupervised detectors were evaluated in-sample on the same training dataset passed into XGBoost, and the supervised data was split with random row sampling across continuous time-series ramps. This caused both feature leakage and temporal leakage. In v2, data leakage is eliminated by:
> 1. Fitting scalers and anomaly detectors **strictly on healthy baseline rows (label=0)**.
> 2. Generating out-of-fold (OOF) detector features using **5-Fold Time-Block / Incident GroupKFold**, ensuring XGBoost is trained only on detector scores from unseen validation blocks.

### Q8: What is the architectural policy regarding AI risk scores and automatic failover?
> **Answer:** Risk-score-driven failover is a configurable operational option, default **OFF**, that remains disabled until the retrained v2 model passes multi-day shadow evaluation on live production telemetry alongside deterministic raw-metric safety rules. In demo and testing environments, the failover controller operates in dry-run mode and requires mandatory server-side shared secret authorization before any real AWS infrastructure operations can be invoked.

