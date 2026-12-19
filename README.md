# AI-Powered Multi-Cloud Management System

An AI-driven system for cloud failure prediction, cost optimization, and security anomaly detection — with migration simulated between two Docker containers standing in for two different clouds. Built with free tools and no real cloud spend.

## Team
- **Atharva** — ML Lead (failure prediction, cost optimization, security detection)
- **Anshuman** — Infra (Docker simulation, migration trigger)
- **Arin** — Backend/Frontend (FastAPI, React dashboard)
- **Aryan** — LLM (Ollama report generation)

## Project Structure
ai-multicloud-management/
├── ml/
│ ├── data/ # datasets (large ones excluded, regenerate via scripts/)
│ ├── notebooks/ # full pipeline notebook: EDA, cleaning, training
│ ├── scripts/ # dataset generator (deterministic, seed=42)
│ └── models/ # trained models + inference modules


## ML Module (`ml/`)

### Why synthetic data
Alibaba Cluster Trace 2018 was the original planned dataset, but EDA showed it has no machine-level failure labels (`status` only contains `USING`/`IMPORT_INSTALLING`) and lacks latency/packet-loss metrics entirely. The solution: use Alibaba's real CPU/memory utilization statistics to ground a synthetic dataset with controlled failure injection — real distributions, controlled labels.

### Regenerating the datasets
```bash
python ml/scripts/synthetic_cloud_data_generator.py
```
Produces two files (not committed to the repo — too large, fully reproducible via fixed seed):
- `failure_prediction_data.csv` — 144,000 rows, 50 machines, 2-day duration, 1-minute granularity, for failure prediction
- `cost_optimization_data.csv` — 1,008,000 rows, 50 machines, 14-day duration, for the underutilization rule

### Models

**1. Failure Prediction** — `ml/models/failure_predictor.py`
Two unsupervised screeners (KNN, Isolation Forest) feed their anomaly scores into a supervised XGBoost classifier.
```python
from failure_predictor import predict_failure_risk
predict_failure_risk(cpu_percent, memory_percent, latency_ms, packet_loss_percent)
→ {"risk_score": 0.0-1.0, "migrate_recommended": bool}
```
Validated result: ~88% recall, ~78-90% precision on held-out test data. Migration threshold: **0.41** (tuned via precision-recall curve).

**2. Cost Optimization** — `ml/models/cost_optimizer.py`
Rule-based (no ML) — flags machines with sustained low CPU/memory usage using a rolling average over a configurable window.
```python
from cost_optimizer import check_cost_optimization
check_cost_optimization(usage_history_df, cpu_threshold=15, mem_threshold=20, days_threshold=3)
→ DataFrame with machine_id, flagged, avg_cpu, avg_mem, longest_underutilized_run_days
```

**3. Security Anomaly Detection** — `ml/models/security_detector.py`
Isolation Forest trained on synthetic access logs with multiple realistic "normal" user profiles (daytime, night-shift, high-transfer roles) so odd hours or large transfers alone don't trigger false positives.
```python
from security_detector import train_security_detector, detect_security_anomaly
detect_security_anomaly(detector, failed_logins, access_hour, data_transfer_mb)
→ {"anomaly_flag": bool, "anomaly_score": float}
```
Validated result: ~83% recall, ~99.5% specificity on a stress-tested dataset including borderline cases.

## For Arin — DB-ready wrapper functions (ml/models/db_adapter.py)

from db_adapter import predict_failure_risk_for_db, normalize_timestamp

predict_failure_risk_for_db(cpu_percent, memory_percent, latency_ms, packet_loss_percent)
→ {"failure_probability": 0-100, "risk_level": "low"/"medium"/"high"/"critical", "migrate_recommended": bool}
Maps directly to the `predictions` table columns.
