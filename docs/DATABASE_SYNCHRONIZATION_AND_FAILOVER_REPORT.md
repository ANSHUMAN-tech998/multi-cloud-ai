# Multi-Cloud AI: Database Synchronization, Automatic Failover & Safe Failback

## 1. Executive Summary & Architecture Overview

The **Multi-Cloud AI** application provides resilient, fault-tolerant infrastructure operations across **AWS** and **Azure**. 

- **Authoritative Primary Database:** AWS RDS PostgreSQL (`ap-south-1` Mumbai)
- **Secondary Standby Database:** Azure Database for PostgreSQL Flexible Server (`centralindia` Pune)
- **Sequence Isolation Guarantee:** All 11 auto-increment sequences in Azure are reserved at `999,999,999`. Any records created during Azure failover are guaranteed IDs $\ge 1,000,000,000$, ensuring zero sequence collisions with existing or future AWS records ($< 1,000,000,000$).
- **Single-Writer Safety Guard:** AWS is the authoritative writer in normal operations. When Azure is active writer during failover, AWS-to-Azure synchronization is **strictly blocked** to prevent stale overwrites.
- **Topological Integrity & Idempotency:** Sync and reconciliation process all 12 database tables in strict dependency order using batched `psycopg2 execute_values` with `ON CONFLICT (pk) DO UPDATE`.
- **Duplicate Preservation:** Preserves all existing duplicate prediction records without deletion or unique constraint alterations.
- **Failover-Aware CloudWatch Collector:** Continually targets the current active writer role, avoiding dropped metrics or retry duplicate spikes.
- **14-Point Pre-Flight Reconciliation Protocol:** Prevents silent corruption via natural-key conflict checks (`applications`, `transaction_journal`, `instances`, `cloud_regions`, `users`), sequence boundary enforcement, and atomic transaction commits.

---

## 2. Multi-Cloud Architecture Diagram

```mermaid
graph TB
    subgraph Client_Layer ["Client & Ingress Layer"]
        UserBrowser["React + Vite Frontend (Port 5173)<br/>MultiCloudDatabaseSection"]
        FastAPIApp["FastAPI Backend (Port 8000)<br/>Dynamic Session Routing Engine"]
        CWCollector["CloudWatch Collector<br/>(aws_metrics.py daemon)"]
    end

    subgraph Coordination_Layer ["Distributed Coordination Layer"]
        ClusterCoord["ClusterCoordinator & Distributed Lease<br/>Table: cluster_coordination<br/>Fencing Token Tracking & State Machine"]
        FailoverMgr["FailoverManager Service<br/>5s Health Probes | 5m Background Sync"]
    end

    subgraph Primary_AWS ["AWS Mumbai (ap-south-1) — Primary Writer"]
        AWSRDS[("AWS RDS PostgreSQL<br/>12 Tables (4,964 Records)<br/>Sequences: Normal (< 1,000,000,000)")]
    end

    subgraph Secondary_Azure ["Azure Central India — Standby Replica"]
        AzurePG[("Azure PostgreSQL Flexible Server<br/>12 Tables (In-Sync Snapshot)<br/>Sequences: Reserved at 999,999,999<br/>IDs Generated: >= 1,000,000,000")]
    end

    UserBrowser -->|REST API Probes| FastAPIApp
    FastAPIApp -->|Queries Coordination Lease| ClusterCoord
    CWCollector -->|Inspects Active Writer Destination| ClusterCoord
    FailoverMgr -->|Health Probes (5s interval)| AWSRDS
    FailoverMgr -->|Target Probe & Lease Check| AzurePG
    
    FastAPIApp -.->|Writes (Normal Operation)| AWSRDS
    FastAPIApp -.->|Writes (Failover Active)| AzurePG
    CWCollector -.->|Metrics (Normal Operation)| AWSRDS
    CWCollector -.->|Metrics (Failover Active)| AzurePG

    FailoverMgr ==>|Idempotent Scheduled Sync (every 5 min)| AzurePG
    FailoverMgr ==>|14-Point Safe Failback & Reconciliation| AWSRDS
```

---

## 3. Core Workflows

### 3.1. AWS-to-Azure Database Synchronization Workflow (Every 5 Minutes)

```mermaid
sequenceDiagram
    autonumber
    participant Sch as FailoverManager Scheduler (5m)
    participant Coord as ClusterCoordinator
    participant AWS as AWS RDS (Primary)
    participant Az as Azure PostgreSQL (Standby)

    Sch->>Coord: Check Active Writer Role
    alt Active Writer == 'azure'
        Coord-->>Sch: GUARD ACTIVE: Abort sync immediately
        Sch->>Sch: Skip run & log audit notice
    else Active Writer == 'aws'
        Sch->>Coord: acquire_sync_lock(lease_seconds=180)
        alt Lease Held by Another Worker
            Coord-->>Sch: Lock Busy (Skip to prevent duplicate jobs)
        else Lease Acquired
            Sch->>Coord: record_sync_start('aws_to_azure', 'scheduler_5min')
            loop For Table in Topological Order (12 Tables)
                Sch->>AWS: Read records in batches (500 rows)
                Sch->>Sch: Wrap JSON/JSONB in Json() objects
                Sch->>Az: Execute execute_values with ON CONFLICT (pk) DO UPDATE
            end
            Sch->>Coord: record_sync_complete(rows_processed, duration_ms, table_stats)
            Sch->>Coord: release_sync_lock()
        end
    end
```

### 3.2. Automatic Failover Workflow

```mermaid
sequenceDiagram
    autonumber
    participant Mon as Health Monitor (5s interval)
    participant AWS as AWS RDS
    participant Az as Azure PostgreSQL
    participant Coord as ClusterCoordinator
    participant App as FastAPI Dynamic Engine
    participant Coll as CloudWatch Collector

    Mon->>AWS: Ping health probe (SELECT 1;)
    AWS-->>Mon: Connection Timeout / Socket Failure (Fail 1)
    Mon->>Mon: consecutive_aws_failures = 1 (No failover on transient glitch)
    Mon->>AWS: Ping health probe
    AWS-->>Mon: Connection Timeout (Fail 2)
    Mon->>AWS: Ping health probe
    AWS-->>Mon: Connection Timeout (Fail 3 >= Threshold)
    
    Mon->>Az: Verify target reachability (SELECT 1;)
    alt Azure Unreachable
        Mon->>Mon: Abort Failover (Prevent two broken nodes)
    else Azure Healthy
        Mon->>Coord: trigger_failover_to_azure(reason="Consecutive health check timeouts")
        Coord->>Az: UPDATE cluster_coordination SET active_writer='azure', fence_token=fence_token+1
        Coord-->>Mon: Failover Committed (Fencing Token #N)
        Mon->>App: engine.dispose() (Evict stale AWS connection pool)
        App->>Az: Route all incoming application sessions to Azure
        Coll->>Az: Route CloudWatch metric writes to Azure
        Mon->>Coord: Stop AWS-to-Azure synchronization
    end
```

### 3.3. Safe Azure-to-AWS Failback Workflow

```mermaid
sequenceDiagram
    autonumber
    participant Op as Operator / Automated Trigger
    participant Reconcile as Reconciliation Service
    participant Az as Azure PostgreSQL
    participant AWS as AWS RDS
    participant Coord as ClusterCoordinator
    participant App as FastAPI Dynamic Engine

    Op->>Reconcile: trigger_failback(dry_run=False)
    Reconcile->>AWS: Confirm AWS RDS healthy & reachable
    Reconcile->>Coord: set_reconciling_state() (Quiesce new writes)
    Reconcile->>Coord: record_sync_start('azure_to_aws', 'failback')
    
    loop For Table in Topological Order (12 Tables)
        Reconcile->>Az: Query records where id >= 1,000,000,000 (Azure-created)
        Reconcile->>AWS: Pre-flight check natural keys (users, applications, tx_journal)
        alt Natural Key Conflict Detected
            Reconcile->>AWS: ROLLBACK transaction immediately
            Reconcile->>Coord: Abort Failback & Log Conflict Diagnostic
        else Zero Conflicts
            Reconcile->>AWS: Idempotent INSERT ON CONFLICT DO NOTHING (Preserve Azure PKs)
        end
    end

    Reconcile->>AWS: safely_advance_aws_sequences() (Advance sequence < 1,000,000,000)
    Reconcile->>AWS: COMMIT reconciliation transaction
    Reconcile->>Coord: trigger_failback_to_aws() (active_writer='aws', state='NORMAL', token+1)
    Reconcile->>Coord: record_sync_complete(rows_reconciled, duration_ms)
    Reconcile->>App: engine.dispose() (Switch sessions back to AWS RDS)
```

---

## 4. API Endpoint Reference

The following endpoints are fully implemented and mounted under `/api/database`:

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Comprehensive application, database connectivity, and cluster health status |
| `GET` | `/api/database/status` | Real-time AWS & Azure connection latency, consecutive failures/successes, active writer role |
| `GET` | `/api/database/replication-status` | Last successful sync timestamp, duration, rows synchronized, replication lag in seconds |
| `GET` | `/api/database/failover-history` | Audit trail of all failover and failback events with fencing tokens and reasons |
| `GET` | `/api/database/sync-history` | Execution history of background and manual synchronization runs (status, duration, table stats) |
| `POST` | `/api/database/sync` | Manually trigger AWS-to-Azure replication (payload: `{"apply_changes": true}`) |
| `POST` | `/api/database/failover` | Manually trigger application failover to Azure (payload: `{"reason": "..."}`) |
| `POST` | `/api/database/failback` | Safely reconcile Azure records and failback to AWS (payload: `{"dry_run": false}`) |

---

## 5. Modified and Created Files

### Backend Services & Logic
- `backend/app/services/cluster_coordinator.py`: Persistent writer coordination, atomic table lease locks, fencing token tracking, and sync audit logging.
- `backend/app/services/database_sync.py`: Topological dependency upserts, JSON/JSONB wrapping, active writer guard, and batched execution.
- `backend/app/services/failover_manager.py`: 5s health monitor, anti-flapping thresholds, Azure reachability probe, connection pool disposal, 5-minute background sync scheduler.
- `backend/app/services/reconciliation.py`: 14-point failback verification, Azure ID preservation ($\ge 1\text{B}$), AWS sequence boundary safety ($< 1\text{B}$), and natural key collision checks.
- `backend/app/services/scoring.py`: Fixed `ON CONFLICT` prediction collision bug; preserves duplicate predictions without crashing.
- `backend/app/cloud/aws_metrics.py`: Failover-aware CloudWatch metric writes to active writer, idempotent inserts, and continuous daemon loop (`--loop`).
- `backend/app/routes/database.py`: Mounted FastAPI routes for monitoring, replication status, sync, failover, and failback.
- `backend/app/database.py`: Dynamic sessionmaker and engine routing via authoritative cluster coordinator.
- `backend/scripts/sync_aws_to_azure.py`: Updated CLI entrypoint routing directly through `execute_sync_aws_to_azure`.
- `backend/scripts/verify_sync_state.py`: Verification utility confirming row count equality across all 12 tables and sequence reservations.
- `backend/tests/test_database_failover_sync.py`: 17 comprehensive automated unit and integration tests covering all requirements with fast mocking.
- `backend/.env.example`: Comprehensive sanitized environment configuration template.

### Frontend Components & Services
- `frontend/src/services/api.js`: Added client methods for all database status, sync, failover, and failback endpoints.
- `frontend/src/components/panels/MultiCloudDatabaseSection.jsx`: Dedicated real-time monitoring and operator control panel for multi-cloud databases.
- `frontend/src/components/panels/MigrationPanel.jsx`: Integrated `MultiCloudDatabaseSection` into the main migration view.

### Backups Maintained
- `backend/app/database.py.audit.bak`
- `backend/app/azure_database.py.audit.bak`
- `backend/scripts/sync_aws_to_azure.py.stage2.bak`
- `backend/app/cloud/aws_metrics.py.stage5.bak`
- `backend/app/services/scoring.py.backup.bak`
- `backend/app/main.py.stage7.bak`
- `frontend/src/services/api.js.stage8.bak`
- `frontend/src/components/panels/MigrationPanel.jsx.stage8.bak`

---

## 6. Test Suite Results

The automated test suite (`backend/tests/test_database_failover_sync.py`) validates all 17 specification requirements:

```text
backend/tests/test_database_failover_sync.py::test_01_aws_database_healthy PASSED          [  5%]
backend/tests/test_database_failover_sync.py::test_02_azure_database_healthy PASSED        [ 11%]
backend/tests/test_database_failover_sync.py::test_03_aws_temporarily_unavailable PASSED   [ 17%]
backend/tests/test_database_failover_sync.py::test_04_aws_repeatedly_unavailable PASSED    [ 23%]
backend/tests/test_database_failover_sync.py::test_05_successful_switch_to_azure PASSED    [ 29%]
backend/tests/test_database_failover_sync.py::test_06_writes_during_azure_failover PASSED  [ 35%]
backend/tests/test_database_failover_sync.py::test_07_sync_stops_during_failover PASSED    [ 41%]
backend/tests/test_database_failover_sync.py::test_08_aws_recovery_threshold PASSED       [ 47%]
backend/tests/test_database_failover_sync.py::test_09_azure_to_aws_reconciliation PASSED   [ 52%]
backend/tests/test_database_failover_sync.py::test_10_duplicate_prevention_on_sync PASSED [ 58%]
backend/tests/test_database_failover_sync.py::test_11_foreign_key_topological_order PASSED[ 64%]
backend/tests/test_database_failover_sync.py::test_12_sequence_collision_prevention PASSED[ 70%]
backend/tests/test_database_failover_sync.py::test_13_natural_key_conflicts_detection PASSED [ 76%]
backend/tests/test_database_failover_sync.py::test_14_scheduler_execution PASSED          [ 82%]
backend/tests/test_database_failover_sync.py::test_15_duplicate_job_prevention_via_distributed_lease PASSED [ 88%]
backend/tests/test_database_failover_sync.py::test_16_application_database_switching PASSED [ 94%]
backend/tests/test_database_failover_sync.py::test_17_collector_database_switching PASSED [100%]

============================= 17 passed in 1.03s ==============================
```

---

## 7. Step-by-Step Demonstration Procedure

### Step 1: Verify Initial Synchronized State
1. Open terminal and run:
   ```powershell
   backend\venv\Scripts\python.exe backend/scripts/verify_sync_state.py
   ```
2. Confirm all 12 tables report identical row counts between AWS and Azure (4,964 total rows).
3. Confirm all 11 Azure auto-increment sequences report `last_value = 999999999`.

### Step 2: Start the Multi-Cloud Application
1. **Backend Server:**
   ```powershell
   cd backend
   venv\Scripts\activate
   uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```
2. **Frontend UI:**
   ```powershell
   cd frontend
   npm run dev
   ```
3. Open `http://localhost:5173` in your browser. Navigate to the **Migration** tab.
4. Observe the **Multi-Cloud Database Synchronization & Failover** section:
   - AWS RDS Status: **Healthy** (Primary Ingress)
   - Azure Status: **Standby**
   - Active Writer: **AWS**
   - Replication Lag: **0.00s**

### Step 3: Demonstrate Scheduled Synchronization
1. In the UI, click **Sync AWS → Azure**.
2. Observe the instant green confirmation notification displaying processed rows and latency in milliseconds.
3. Switch to the **Synchronization Log** tab to view the recorded execution record.

### Step 4: Demonstrate Controlled Application Failover
1. Click **Failover to Azure**.
2. Confirm the browser prompt.
3. Observe:
   - Active Writer badge immediately flips to **AZURE** (amber highlight).
   - Azure Status changes to **Failover active**.
   - AWS Status changes to **Standby**.
   - Fencing Token increments (e.g., `#2`).
   - Safety Guard lock indicates: **Blocked (Azure Active)**.
4. Try clicking **Sync AWS → Azure**; verify that synchronization is strictly prevented to protect Azure writes.

### Step 5: Demonstrate Writes During Failover
1. Create a transaction or operational metric while in failover mode.
2. The record is committed directly to Azure with an ID $\ge 1,000,000,000$.

### Step 6: Demonstrate Safe Failback & Reconciliation
1. Click **Safe Failback to AWS**.
2. The reconciliation engine runs pre-flight natural key checks, pulls Azure-created records, safely synchronizes them into AWS RDS, advances AWS sequences safely $< 1,000,000,000$, and restores AWS as active writer.
3. Observe:
   - Active Writer badge returns to **AWS** (green highlight).
   - Fencing token increments (e.g., `#3`).
   - Safety Guard lock returns to **Active & Enforced**.
   - Both databases remain 100% consistent with zero duplicate records or ID collisions.
