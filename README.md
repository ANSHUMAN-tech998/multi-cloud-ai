# AI-Powered Multi-Cloud Management System

A system that watches a live cloud server, predicts failure with machine learning, and **automatically migrates the application from AWS to Azure** when predicted risk crosses 80%, with write fencing so two clouds never accept writes at the same time.


> Demo video: https://drive.google.com/file/d/1fHrE-0BF07TT5M1gOtiLWxO4BWNMWhVr/view?usp=sharing


## Who it's for

Developers and companies running services in the cloud need a better way to manage their instances. When traffic on a server increases, the service often needs to move to another instance or another cloud. Today this is mostly manual: monitoring tools alert only after something has failed, and then someone has to rebuild the service, copy the data and switch the traffic. These techniques work, but they are slow, reactive and costly. This project shows a better way to do it. It watches each instance, predicts a failure before it happens, and automatically migrates the service to another cloud. It automates the workflow end to end and keeps cost use to a minimum, so teams can bring newer cloud technology into their current setup without rebuilding everything by hand.

## Headline result

Real load (CPU, memory and network delay) was applied to an AWS EC2 instance. The risk score rose to **98.19% (CRITICAL)** and the pipeline started an AWS to Azure migration on its own:

| Item | Value |
|---|---|
| Trigger | `failure_prediction`, risk 98.19% (gate 80%) |
| Cutover time | **9.24 s** (start to completed) |
| Final database sync | 8,375 rows, 4 tables verified |
| Azure write test | accepted |
| AWS write test | rejected with **HTTP 403** (fenced) |
| Fence token | 22 |

## How it works

```
Monitor  ->  Predict  ->  Decide  ->  Migrate  ->  Verify  ->  Report
```

1. **Monitor.** CPU, memory, latency and packet loss are collected from the AWS EC2 instance and stored in PostgreSQL (AWS RDS).
2. **Predict.** An Isolation Forest and a KNN detector each score the metrics. Their scores and the raw metrics go into an XGBoost model that outputs a 0 to 100 failure risk.
3. **Decide.** If risk is 80% or higher and AWS is the active writer, the pipeline starts a cross-cloud migration.
4. **Migrate (5 stages).** Health check of Azure, final AWS to Azure database sync with row verification, fence AWS and promote Azure, move the instance's cloud tag to Azure, then verify (Azure accepts a write, AWS returns 403). If verification fails, the migration is aborted and a rollback to AWS is attempted (the rollback path is implemented but was not exercised in our test runs).
5. **Hard-failure path.** A separate monitor on the Azure VM fails over if both the AWS backend and RDS are unreachable for 3 checks in a row.

A single saturated resource is not treated as failure. In our tests CPU alone at about 100% scored below 0.1%; the score rose sharply only when CPU, memory and latency degraded together.

## Architecture

| Layer | Technology |
|---|---|
| Primary cloud | AWS EC2 (Mumbai), RDS PostgreSQL |
| Standby cloud | Azure VM and Azure PostgreSQL (Central India) |
| Backend | FastAPI, SQLAlchemy, Docker |
| ML | scikit-learn (Isolation Forest), PyOD-style KNN, XGBoost |
| Frontend | React, Vite, Tailwind |
| Infrastructure | Terraform (AWS) |

Key safety mechanisms: a monotonic **fence token** and write-fencing middleware, database sync every 5 minutes, row-count verification before cutover, and an abort-and-rollback path.

## Where AWS fits

| AWS service | What it does in this project |
|---|---|
| EC2 (Mumbai) | Runs the monitored application and the telemetry collector. The stress tests are applied to this instance. |
| RDS PostgreSQL | Primary database for metrics, predictions and migration records. It is the source for the sync to Azure. |
| Terraform (AWS provider) | Provisions the AWS infrastructure as code. |

Azure is the migration target: the same Docker image runs on an Azure VM with an Azure PostgreSQL standby.

## Repository layout

```
backend/    FastAPI app (app/routes, app/services, app/ml, app/cloud), Dockerfile, tests
frontend/   React dashboard
ml/         training, calibration and retraining scripts, v2 shadow model
Terraform/  AWS infrastructure definition
docs/       design notes and reports
```

Datasets, Terraform state and provider binaries are not committed.

## Running it

**Backend**
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

**Frontend**
```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

**Configuration** is read from environment variables (see `backend/app/database.py` for the database settings). Never commit a `.env` file. Variables used by the code include:

`DB_PASSWORD`, `DEMO_TOKEN`, `MIGRATION_SHARED_SECRET`, `NODE_ROLE`, `REGION`, `AWS_BACKEND_URL`, `AZURE_BACKEND_URL`, `ENABLE_FAILOVER_MONITOR`, `ENABLE_MIGRATION_PIPELINE`, `ENABLE_SYNC_SCHEDULER`, `SYNC_INTERVAL_SECONDS`.

The migration pipeline runs on the Azure host (`ENABLE_MIGRATION_PIPELINE=true`).

## Reproducing the demo

1. Restore a clean baseline (AWS active writer):
   ```bash
   cd backend
   python -m app.services.restore_baseline
   ```
2. On the AWS instance, apply combined load (needs `stress-ng` and `tc`):
   ```bash
   sudo tc qdisc add dev ens5 root netem delay 200ms loss 5%
   stress-ng --cpu 2 --vm 1 --vm-bytes 1100M --vm-keep --timeout 1200s
   ```
   (Sized for a 2 GB instance. Remove the delay afterwards with `sudo tc qdisc del dev ens5 root`.)
3. Wait for the next telemetry and pipeline cycles (see the timing note below), then check:
   ```bash
   curl http://<azure-host>:8000/health
   curl http://<azure-host>:8000/api/migrations/latest
   ```
   `active_database` becomes `azure`, the fence token increases, and the migration record shows `status: completed`.

## Timing note

Telemetry is sampled every 5 minutes and the migration pipeline checks every 5 minutes. The migration itself takes about 9 seconds, but a breach can take up to about 10 minutes to be acted on, and the dashboard cards update on the next cycle after a cutover. The interval was kept at 5 minutes to limit database growth and sync load.

## Test results (EC2 stress runs)

| Scenario | CPU | Memory | Latency | Risk |
|---|---|---|---|---|
| CPU only | 76.43% | 38.29% | 1.39 ms | 0.03% |
| CPU and memory | 99.92% | 51.41% | 1.47 ms | 0.04% |
| Latency only | 3.42% | 40.74% | 403 ms | 0.07% |
| Combined, 1 GB instance | 100% | 54.97% | 5,607 ms | 67.31% (HIGH) |
| Combined, 2 GB instance | 94.96% | 79.42% | 5,604 ms | **98.19% (CRITICAL), migration triggered** |

Other scenarios verified: demo-spike migration (about 9 s), hard failure of AWS (Azure promoted after 3 dual-signal failures), single-signal failure (no false failover), and verification mismatch (migration aborted before cutover).

## Limitations

- Prototype on small instances; each result is from a single run, not repeated trials.
- Writes accepted by AWS between the last sync and the fence are not replicated to Azure, and writes made on Azure are not automatically reconciled back to AWS.
- Row-level verification covers 4 of the 12 replicated tables.
- The risk model is trained on synthetic data with injected failures (real CPU and memory distributions, controlled labels).
- In the same-cloud (Mumbai to Singapore) pipeline, several steps (target selection, provisioning, deployment, traffic redirect) record status messages rather than performing the action; the cross-cloud AWS to Azure path performs real cutover steps.
- The 200 ms network delay was added with `tc netem`; the dashboard's packet-loss metric did not register the added loss.
