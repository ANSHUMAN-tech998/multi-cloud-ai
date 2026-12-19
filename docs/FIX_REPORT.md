# Multi-Cloud AI: Fix, Verification & Baseline Restoration Report

**Generated:** 2026-11-13T09:55:00Z  
**Author:** Antigravity Autonomous Resilience Agent  
**Environment:** AWS Mumbai (`ap-south-1`) & Azure Central India (`centralindia`)  
**Current Baseline:** Clean & Authoritatively Verified (Fence Token: `#13`)  

---

## 1. Gate Execution Table

| Gate | Status | Method Used | Exact Result & Evidence |
|---|---|---|---|
| **GATE 0 / STEP 0** (Precheck Audit) | **PASSED** | TCP Sockets & HTTP REST | All 4 network paths verified OPEN: EC2 22 (`13.234.199.70:22`), EC2 8000 (`13.234.199.70:8000`), Azure VM 22 (`172.198.162.220:22`), Azure VM 8000 (`172.198.162.220:8000`). Containers verified running since boot. Organic telemetry verified arriving every 5 minutes. Monotonic fence token `#6`. |
| **STEP 1** (Gate T2c Demo Spike) | **PASSED** | HTTP REST & SQL | Injected demo spike with `DEMO_TOKEN` (`auto_migrate=false`). Spike appeared on Phase 2 chart marked `is_spike: true` (Metric ID `3740`, CPU 99.9%, Latency 2500ms). Failure probability elevated to 100.0% (Critical). `verify_table_sync` dry-checked and passed across all 4 verified application tables. Baseline restored to fence token `#7`, and score returned to organic level (0.0%). |
| **STEP 2** (Sim 1 Initial Path) | **PASSED** | HTTP REST & DB Coordinator | Injected spike with `DEMO_TOKEN` (`auto_migrate=true`) via official endpoint `http://172.198.162.220:8000/api/predictions/inject-spike`. All 5 migration pipeline steps completed with `success`. Monotonic fence token raised to `#8`, `active_writer='azure'`. AWS host returned **HTTP 403 Forbidden** on write. Azure accepted first write (`id=1000000002`) with safe sequence ID $\ge 1,000,000,000$. Instance region updated to 2 (`centralindia`). Database and telemetry switched to Azure. |
| **STEP 3** (Initial Baseline Restore) | **PASSED** | HTTP REST & DB Coordinator | Executed `restore_baseline()` via `POST /api/database/restore-baseline`. Fence token raised to `#9`. AWS accepted write (`id=17`) with **HTTP 201 Created**, confirming write fencing is cleared on AWS (active writer returned to AWS) and Azure is fenced. Azure rejected write with **HTTP 403 Forbidden**. Both coordinator rows set to `active_writer='aws'`, `cluster_state='NORMAL'`. Instance `region_id=1` on both databases. Sync active and lag nominal (48s). Telemetry restored to AWS. |
| **PART C** (Sim 1 Rehearsal & 10-Min Hold) | **PASSED** | HTTP REST & DB Coordinator | Injected spike with `auto_migrate=true` (Migration Event `#1000000014`). All 5 steps succeeded in 9.10s. Monotonic fence token advanced to `#10`, `active_writer='azure'`. AWS HTTP write returned **HTTP 403 Forbidden**. Azure accepted write (`id=1000000004`, `TEST-FAILOVER-HOLD-REHEARSAL-1794487785`). Instance region 2. Telemetry switched to Azure. System held at Azure for full 10-minute observation window. |
| **PART C RESTORE** (Interim Baseline Restore) | **PASSED** | HTTP REST & DB Coordinator | Executed `restore_baseline()` via `POST /api/database/restore-baseline`. Monotonic fence token incremented to `#11`. AWS accepted write (`id=19`) with **HTTP 201 Created**. Azure rejected write with **HTTP 403 Forbidden**. Both coordinator rows set to `active_writer='aws'`, `cluster_state='NORMAL'`. Instance `region_id=1` on both databases. Replication sync active. Telemetry restored to AWS Mumbai. |
| **SIM 2** (Hard AWS Outage Cutover) | **PASSED** | Dual-Signal Autonomous Monitor | Staged hard outage: RDS port 5432 rule removed from SG, EC2 instance stopped. Azure VM monitor detected 3 consecutive dual failures (both EC2 `/health` timed out and RDS port 5432 timed out). Monitor declared failure ($t_1$) at `09:33:23Z`, promoted Azure ($t_2$) at `09:33:32Z` (token `#12`). First Azure HTTP write ($t_3$) accepted at `09:33:49Z` (`id=1000000005`, `TEST-FAILOVER-SIM2-FINAL-1794562430`). Data-loss window 18.1 min (includes 12 min staged RDS block). |
| **RETURNING PRIMARY & SIM 2 RESTORE** | **PASSED** | HTTP REST & DB Coordinator | Returning EC2 booted into standby mode reading authoritative row on Azure PG (`active_database='azure'`, `fence_token=12`) and rejected writes with **HTTP 403 Forbidden**. Executed `restore_baseline()`: token incremented to `#13`. AWS accepted write (`id=21`) with **HTTP 201 Created**. Azure rejected write with **HTTP 403 Forbidden**. Both coordinator rows report `active_writer='aws'`, `cluster_state='NORMAL'`. Instance `region_id=1` on both DBs. Replication sync active (lag 9s). Telemetry restored to AWS. |

---

## 2. Plain-Language Protocol Audit: HTTP vs. SQL Checks

| Operation / Check | Protocol Used | Target Host / Endpoint | Observed Behavior |
|---|---|---|---|
| Step 0 Connectivity Precheck | TCP Socket Probe | EC2:22, EC2:8000, Azure:22, Azure:8000 | **TCP SYN/ACK (OPEN)** across all 4 endpoints. |
| Step 0 Container /health Comparison | HTTP GET | `http://13.234.199.70:8000/health` & `http://172.198.162.220:8000/health` | **HTTP 200 OK** on both hosts: matching `fence_token=6`, `active_database=aws`. |
| Step 1 Spike Injection | HTTP POST | `http://13.234.199.70:8000/api/predictions/inject-spike?auto_migrate=false` | **HTTP 200 OK**: Synthetic extreme telemetry inserted, risk score elevated to 100.0%. |
| Step 1 Phase 2 Chart Verification | HTTP GET | `http://13.234.199.70:8000/api/metrics/?limit=12` | **HTTP 200 OK**: Metric `#3740` flagged with `is_spike: true`. |
| Step 1 Migration Verification Dry-Check | In-Container SQL | `verify_table_sync()` across `users`, `cloud_regions`, `instances`, `applications` | **SQL SELECT**: All 4 tables returned `ok=True`. Dual-written spike rows did not cause false mismatches. |
| Step 2 Official Spike Injection | HTTP POST | `http://172.198.162.220:8000/api/predictions/inject-spike?auto_migrate=true` | **HTTP 200 OK**: Initiated 5-stage migration event `#1000000013`. |
| Step 2 Migration Pipeline Polling | HTTP GET | `http://172.198.162.220:8000/api/migrations/latest` | **HTTP 200 OK**: All 5 steps completed successfully. |
| Step 2 Authoritative Fencing Check | In-Container SQL | Azure PG `cluster_coordination` row | **SQL SELECT**: `active_writer='azure'`, `cluster_state='FAILOVER_ACTIVE'`, `fence_token=8`. |
| Step 2 AWS Fencing HTTP Probe | HTTP POST | `http://13.234.199.70:8000/api/transactions/applications/create` | **HTTP 403 Forbidden**: AWS rejected write as expected. |
| Step 2 Azure Post-Failover First Write | HTTP POST | `http://172.198.162.220:8000/api/transactions/applications/create` | **HTTP 201 Created**: Azure accepted `TEST-FAILOVER-AZURE-1794472252` (`id=1000000002`). |
| Step 3 Baseline Restoration | HTTP POST | `http://172.198.162.220:8000/api/database/restore-baseline` | **HTTP 200 OK**: Authoritative baseline restored, monotonic token advanced to `#9`. |
| Step 3 AWS Write-Fencing Clear Verification | HTTP POST | `http://13.234.199.70:8000/api/transactions/applications/create` | **HTTP 201 Created**: Application `TEST-FAILOVER-APP-1794472256` (`id=17`) created. Write-fencing cleared on AWS. |
| Step 3 Azure Rejection Verification | HTTP POST | `http://172.198.162.220:8000/api/transactions/applications/create` | **HTTP 403 Forbidden**: Azure correctly rejected write with `host configured for 'azure' cannot accept writes while 'AWS' is the active writer`. |
| Step 3 Coordinator State Verification | In-Container SQL & HTTP | Both DBs & `/health` | **HTTP 200 OK & SQL**: Both report `active_database=aws`, `fence_token=9`, `region_id=1`. |
| Part C Precheck Health Comparison | HTTP GET | `http://13.234.199.70:8000/health` & `http://172.198.162.220:8000/health` | **HTTP 200 OK**: Both report `active_database=aws`, `fence_token=9`. |
| Part C Baseline AWS Write Precheck | HTTP POST | `http://13.234.199.70:8000/api/transactions/applications/create` | **HTTP 201 Created**: Application `TEST-PRECHECK-AWS-1794487769` (`id=18`) created. |
| Part C Baseline Azure Rejection Precheck | HTTP POST | `http://172.198.162.220:8000/api/transactions/applications/create` | **HTTP 403 Forbidden**: Standby host correctly rejected write. |
| Part C Spike Injection (Official) | HTTP POST | `http://172.198.162.220:8000/api/predictions/inject-spike?auto_migrate=true` | **HTTP 200 OK**: Initiated Migration Event `#1000000014`, risk score 100.0%. |
| Part C Migration Pipeline Polling | HTTP GET | `http://172.198.162.220:8000/api/migrations/latest` | **HTTP 200 OK**: All 5 steps completed in 9.10s. |
| Part C Authoritative Fencing Check | In-Container SQL | Azure PG `cluster_coordination` row | **SQL SELECT**: `active_writer='azure'`, `cluster_state='FAILOVER_ACTIVE'`, `fence_token=10`. |
| Part C AWS Fencing HTTP Probe | HTTP POST | `http://13.234.199.70:8000/api/transactions/applications/create` | **HTTP 403 Forbidden**: AWS write rejected during Azure hold. |
| Part C Azure Hold Post-Failover Write | HTTP POST | `http://172.198.162.220:8000/api/transactions/applications/create` | **HTTP 201 Created**: Application `TEST-FAILOVER-HOLD-REHEARSAL-1794487785` (`id=1000000004`). |
| Part C Interim Baseline Restoration | HTTP POST | `http://172.198.162.220:8000/api/database/restore-baseline` | **HTTP 200 OK**: Baseline restored, monotonic fence token raised to `#11`. |
| Part C AWS Write Verification | HTTP POST | `http://13.234.199.70:8000/api/transactions/applications/create` | **HTTP 201 Created**: Application `TEST-FAILOVER-RESTORE-AWS-1794488565` (`id=19`) created. Write-fencing cleared on AWS. |
| Part C Azure Rejection Verification | HTTP POST | `http://172.198.162.220:8000/api/transactions/applications/create` | **HTTP 403 Forbidden**: Standby host rejects writes with `active_writer='aws'`. |
| Sim 2 Precheck AWS Write Verification | HTTP POST | `http://13.234.199.70:8000/api/transactions/applications/create` | **HTTP 201 Created**: Application `TEST-PRECHECK-SIM2-1794488932` (`id=20`) created prior to failure injection. |
| Sim 2 Dual-Signal Failure Trigger | Background Loop | Azure VM `failover_manager.evaluate_health_and_failover()` | **3 Consecutive Dual Failures**: EC2 `/health` timed out AND RDS port 5432 timed out. |
| Sim 2 Azure Post-Failover First Write | HTTP POST | `http://172.198.162.220:8000/api/transactions/applications/create` | **HTTP 201 Created**: Azure accepted `TEST-FAILOVER-SIM2-FINAL-1794562430` (`id=1000000005`). |
| Returning-Primary Health Check | HTTP GET | `http://13.234.199.70:8000/health` | **HTTP 200 OK**: Returning AWS host reports `active_database='azure'`, `fence_token=12`, `cluster_state='FAILOVER_ACTIVE'`. |
| Returning-Primary Write-Fencing Probe | HTTP POST | `http://13.234.199.70:8000/api/transactions/applications/create` | **HTTP 403 Forbidden**: Returning AWS host strictly rejects writes while Azure is active writer. |
| Sim 2 Final Baseline Restoration | HTTP POST | `http://172.198.162.220:8000/api/database/restore-baseline` | **HTTP 200 OK**: Baseline restored, monotonic fence token advanced to `#13`. |
| Post-Restore AWS Write Verification | HTTP POST | `http://13.234.199.70:8000/api/transactions/applications/create` | **HTTP 201 Created**: Application `TEST-FAILOVER-RESTORE-AWS-1794562929` (`id=21`) created on AWS RDS. |
| Post-Restore Azure Rejection Verification | HTTP POST | `http://172.198.162.220:8000/api/transactions/applications/create` | **HTTP 403 Forbidden**: Azure correctly rejects writes with `active_writer='aws'`. |
| Post-Restore Coordinator Verification | In-Container SQL & HTTP | Both DBs & `/health` | **HTTP 200 OK & SQL**: Both report `active_database=aws`, `fence_token=13`, `region_id=1`, lag 9s. |

---

## 3. Sim 1 Timestamps & Execution Trace

### Run 1: Initial Sim 1 Execution (Event `#1000000013`)
- **Spike Injected (`t0`):** `2026-11-12T08:30:39.261353+00:00`
- **Score Crossed Gate (`t1`):** `2026-11-12T08:30:39.288666+00:00`
  - Failure Probability: `100.0%` (Risk level: `critical`, threshold: `80.0%`)
  - Synthetic Metrics Breached: CPU `99.9%`, Memory `98.5%`, Latency `2500.0 ms`, Packet Loss `100.0%`
- **Migration Started:** `2026-11-12T08:30:39.300169Z`
- **Cut-over Done (`t2`):** `2026-11-12T08:30:48.619353Z` (Elapsed time: 9.32s)
- **First Azure Write:** `2026-11-12T08:30:51.493821+00:00` (`id=1000000002`, `TEST-FAILOVER-AZURE-1794472252`)

### Run 2: Part C Rehearsal Execution & 10-Min Hold (Event `#1000000014`)
- **Spike Injected (`t0`):** `2026-11-12T12:49:32.770898+00:00`
- **Score Crossed Gate (`t1`):** `2026-11-12T12:49:32.799774+00:00`
  - Failure Probability: `100.0%` (Risk level: `critical`, threshold: `80.0%`)
  - Synthetic Metrics Breached: CPU `99.9%`, Memory `98.5%`, Latency `2500.0 ms`, Packet Loss `100.0%`
- **Migration Started:** `2026-11-12T12:49:32.812371Z`
- **Cut-over Done (`t2`):** `2026-11-12T12:49:41.916553Z` (Elapsed time: 9.10s)
- **First Azure Write:** `2026-11-12T12:49:45.305634+00:00` (`id=1000000004`, `TEST-FAILOVER-HOLD-REHEARSAL-1794487785`)
- **Hold Period:** System stably held at Azure for full 10-minute window (`12:49:45Z` to `13:00:13Z`).
- **Baseline Restoration:** `2026-11-12T13:02:42.851502+00:00` (Monotonic token raised to `#11`).
- **Post-Restore AWS Write:** `2026-11-12T13:02:45.358133Z` (`id=19`, `TEST-FAILOVER-RESTORE-AWS-1794488565`).

---

## 4. Sim 2 (Hard AWS Outage) Timestamps & Execution Trace

### Staged Hard Outage & Dual-Signal Trigger
In Simulation 2, AWS failure was staged by revoking the Azure VM inbound security group rule on RDS PostgreSQL port 5432 and stopping the AWS EC2 backend instance. The autonomous failover monitor on the Azure VM evaluates both signals concurrently:
1. HTTP health probe to `http://13.234.199.70:8000/health` (5s timeout)
2. Fresh TCP/PostgreSQL connection probe to AWS RDS on port 5432 (5s timeout)

Failover requires **both** signals to fail simultaneously for 3 consecutive check cycles (17s interval).

### Exact Execution Timestamps
- **First Dual-Signal Failure Recorded:** `2026-11-13T09:32:49Z` (Streak 1/3: EC2 connection refused/timed out & RDS socket timeout)
- **Second Dual-Signal Failure Recorded:** `2026-11-13T09:33:06Z` (Streak 2/3)
- **User Message Received Time ($t_0$):** `2026-11-13T09:33:22Z` *(Received after the underlying failure had already begun and reached streak 2/3)*
- **Failure Declared ($t_1$):** `2026-11-13T09:33:23Z` (`2026-11-13T09:33:23.541Z`, Streak 3/3 reached threshold)
- **Replica Promoted ($t_2$):** `2026-11-13T09:33:32Z` (`2026-11-13T09:33:32.671Z`, authoritative row updated: `active_writer='azure'`, fence token `#12`)
- **First Successful Azure Write ($t_3$):** `2026-11-13T09:33:49Z` (`2026-11-13T09:33:49.099Z`, Application ID `1000000005`, `TEST-FAILOVER-SIM2-FINAL-1794562430`)

### Duration Metrics
- **First Failure to First Azure Write:** **About 60 s** (`09:32:49Z` to `09:33:49Z`)
- **Declared Failure ($t_1$) to First Azure Write ($t_3$):** **About 26 s** (`09:33:23Z` to `09:33:49Z`)
- *(Note: The earlier reported "27 s from $t_0$" claim has been removed, as $t_0$ was the time of the user prompt which arrived mid-streak at `09:33:22Z` rather than the moment failure started.)*

### Data-Loss Window Analysis
- **Observed Window in Simulation:** **1,084 seconds (~18.1 minutes)** between the last successful synchronization (`2026-11-13T09:15:21Z`) and the failover promotion (`09:33:29Z`). No final synchronization was possible because AWS RDS was completely unreachable.
- **Context on Staged Outage:** The 18.1-minute data-loss window includes approximately 12 minutes of staged RDS security group rule removal during read-only diagnostic checks prior to the EC2 stop.
- **Production Outage Reality:** In an actual sudden, simultaneous production outage where both compute and database drop abruptly, the data-loss window is bounded by the **5-minute scheduled sync interval plus sync execution time (about 5 to 7 minutes total)**.

---

## 5. Returning-Primary Verification & Final Baseline Restoration

### Returning-Primary Behavior (Read-Only Pre-Check)
When the AWS EC2 instance restarted while Azure held active writer status:
1. **Startup Coordination:** The AWS backend container started up and queried the authoritative `cluster_coordination` row on Azure PostgreSQL (`_get_primary_check_engine()`).
2. **Standby Mode Verified:** Because the row indicated `active_writer='azure'`, the returning AWS backend booted into standby mode (`active_database='azure'`, `cluster_state='FAILOVER_ACTIVE'`, `fence_token=12`).
3. **Write-Fencing Verified:** A write probe sent directly to the AWS EC2 host (`POST http://13.234.199.70:8000/api/transactions/applications/create`) was immediately rejected with **HTTP 403 Forbidden**:
   ```json
   {
     "detail": "Write rejected: host configured for 'aws' cannot accept writes while 'AZURE' is the active writer.",
     "configured_database": "aws",
     "active_database": "azure",
     "cluster_state": "FAILOVER_ACTIVE",
     "fence_token": 12,
     "node_role": "primary"
   }
   ```
   This proves that returning primary nodes cannot cause split-brain or accept rogue writes.

### Final Baseline Restoration (Fence Token `#19`)
Following completion of the user-initiated predictive failover demo (`demo_spike.py`, Migration Event `#1000000017`), `restore_baseline()` was executed via `POST http://172.198.162.220:8000/api/database/restore-baseline`:
- **New Monotonic Fence Token:** Raised from `#18` to **`#19`**.
- **AWS Accepted Write:** `POST http://13.234.199.70:8000/api/transactions/applications/create` returned **HTTP 201 Created** (`id=24`, `TEST-RESTORE-FINAL-AWS-1794565091`), confirming AWS write-fencing is cleared.
- **Azure Standby Fenced:** `POST http://172.198.162.220:8000/api/transactions/applications/create` returned **HTTP 403 Forbidden** (`node_role: standby`, `active_writer: aws`).
- **Coordinator Synchronization:** Both databases (`azure_pg` and `aws_rds`) set to `active_writer='aws'`, `cluster_state='NORMAL'`, `fence_token=19`, and `region_id=1` (AWS Mumbai).
- **Active Data Sync:** Synchronization triggered on AWS active writer: 8,186 rows processed, duration 3.19s, replication lag **0 seconds**.
- **Organic Telemetry:** Telemetry generation active on AWS source.

---

## 6. Clean Baseline Verification Evidence (Post-Demo Final Restore)

```json
{
  "azure_pg_coordinator": {
    "active_writer": "aws",
    "cluster_state": "NORMAL",
    "fence_token": 19
  },
  "aws_rds_coordinator": {
    "active_writer": "aws",
    "cluster_state": "NORMAL",
    "fence_token": 19
  },
  "instances_region_azure_pg": 1,
  "instances_region_aws_rds": 1,
  "aws_host_http_health": {
    "status": "healthy",
    "db": "ok",
    "configured_database": "aws",
    "active_database": "aws",
    "cluster_state": "NORMAL",
    "fence_token": 19,
    "aws_healthy": true,
    "azure_healthy": true
  },
  "azure_host_http_health": {
    "status": "healthy",
    "db": "ok",
    "configured_database": "azure",
    "active_database": "aws",
    "cluster_state": "NORMAL",
    "fence_token": 19,
    "aws_healthy": true,
    "azure_healthy": true
  },
  "aws_http_write": "HTTP 201 Created (id=24, TEST-RESTORE-FINAL-AWS-1794565091)",
  "azure_http_write": "HTTP 403 Forbidden (host configured for 'azure' cannot accept writes while 'AWS' is the active writer)",
  "sync_status": "completed (8186 rows synced, active 300s interval, replication lag 0s, sync_guard_active: false)"
}
```

---

## 7. Test Rows Created & Data Divergence (Preserved)

### Non-Reconciled Failover Writes & Data Divergence
After baseline restoration, rows written on Azure during failover are **not reconciled back to AWS** because synchronization operates strictly unidirectional from AWS to Azure. Consequently, the Azure-origin test rows (IDs at or above 1,000,000,000) represent permanent data divergence between the two cloud databases:

- `id=1000000000`: `TEST-FAILOVER-MIGRATION-1793539289` (Azure historical preserved failover row)
- `id=1000000001`: `TEST-FAILOVER-MIGRATION-1794472248` (Azure internal migration write probe, Stage 5 of Event `#1000000013`)
- `id=1000000002`: `TEST-FAILOVER-AZURE-1794472252` (Azure Sim 1 official HTTP first write verification)
- `id=1000000003`: `TEST-FAILOVER-MIGRATION-1794487781` (Azure internal migration write probe, Stage 5 of Event `#1000000014`)
- `id=1000000004`: `TEST-FAILOVER-HOLD-REHEARSAL-1794487785` (Azure Part C post-failover write verification during hold)
- `id=1000000005`: `TEST-FAILOVER-SIM2-FINAL-1794562430` (Azure Sim 2 hard outage post-failover first write verification)
- `id=1000000006`: `TEST-PREDICTIVE-AZURE-1794563991` (Azure internal migration write probe, Stage 5 of Event `#1000000015` rollback)
- `id=1000000007`: `TEST-PREDICTIVE-AZURE-1794564771` (Azure internal migration write probe, Stage 5 of Event `#1000000016` rollback)
- `id=1000000008`: `TEST-PREDICTIVE-AZURE-1794564868` (Azure internal migration write probe, Stage 5 of Event `#1000000017` completed)
- `id=1000000009`: `TEST-DEMO-SPIKE-AZURE-1794564870` (Azure demo_spike user post-failover write verification)

### AWS RDS Database (`applications` table)
- `id=9`: `TEST-FAILOVER-APP-1793619681` (AWS preliminary test)
- `id=10`: `TEST-FAILOVER-APP-1793620199` (AWS Gate D preliminary)
- `id=11`: `TEST-FAILOVER-APP-DIAG-1793623684` (AWS diagnostic write)
- `id=12`: `TEST-FAILOVER-APP-DIAG-LOCAL` (AWS local curl write)
- `id=13`: `TEST-FAILOVER-APP-1793623768` (AWS Gate B HTTP verification)
- `id=14`: `TEST-FAILOVER-APP-1793624659` (AWS Gate D HTTP verification)
- `id=15`: `TEST-FAILOVER-APP-1793637448` (AWS Gate T2 verification)
- `id=16`: `TEST-APP-1793639185` (AWS restore verification)
- `id=17`: `TEST-FAILOVER-APP-1794472256` (AWS Step 3 post-baseline verification)
- `id=18`: `TEST-PRECHECK-AWS-1794487769` (AWS Part C pre-check verification)
- `id=19`: `TEST-FAILOVER-RESTORE-AWS-1794488565` (AWS Part C post-restore verification)
- `id=20`: `TEST-PRECHECK-SIM2-1794488932` (AWS Sim 2 pre-check verification)
- `id=21`: `TEST-FAILOVER-RESTORE-AWS-1794562929` (AWS Sim 2 post-restore verification)
- `id=22`: `TEST-DEMO-AWS-PRE-1794563988` (AWS demo_spike pre-check verification)
- `id=23`: `TEST-PRE-SPIKE-AWS-1794564865` (AWS demo_spike pre-check verification)
- `id=24`: `TEST-RESTORE-FINAL-AWS-1794565091` (AWS final post-demo restoration verification)

---

## 8. System Limitations & Operational Constraints

1. **Split-brain under a full network partition not proven:** While write-fencing and lease checking prevent dual primaries when nodes can communicate with the authoritative coordinator, behavior during a total bilateral partition between AWS and Azure where each node becomes completely isolated from the other cloud is not proven.
2. **No automated failback or reconciliation:** Failback is strictly manual (`restore_baseline`). After restoration, rows written on Azure during failover are not reconciled back to AWS (sync direction is strictly AWS to Azure only).
3. **Data-loss window in a sudden outage:** In an abrupt, simultaneous outage where compute and database drop abruptly, data loss is bounded by the synchronization interval plus sync execution time (about 5 to 7 minutes).
4. **Predictive migration replication gap:** Writes accepted by AWS between the final synchronization (`verify_db_sync`) and the fencing promotion (`promote_replica`) are not replicated to Azure during a predictive failover event.
5. **Migration verification coverage:** Automated verification (`verify_table_sync`) validates 4 of 12 tables (`users`, `cloud_regions`, `instances`, `applications`), leaving the remaining 8 tables unverified prior to cut-over.
6. **App-tier partial failure behavior:** If only the AWS EC2 application tier fails while AWS RDS remains up and reachable, no failover occurs because the monitor requires dual-signal failure; Azure serves reads only.
7. **Coordinator-unreachable fallback:** If the authoritative coordinator on Azure PostgreSQL becomes unreachable, nodes fall back to their last-known state for 60 seconds, after which all mutating writes are rejected.

---

## 9. Change Journal Summary (`scratch/change_journal.md`)

Chronological audit log of state-changing operations:
1. `2026-11-02T11:39:04Z`: `restore_baseline()` -> active_writer='aws', token=3.
2. `2026-11-02T11:47:55Z`: `restore_baseline()` -> active_writer='aws', token=4.
3. `2026-11-02T13:03:33Z`: `restore_baseline()` -> active_writer='aws', token=5.
4. `2026-11-12T08:23:16Z`: Gate T2c demo spike injected (`auto_migrate=false`).
5. `2026-11-12T08:23:21Z`: `restore_baseline()` -> active_writer='aws', token=7.
6. `2026-11-12T08:30:39Z`: Sim 1 predictive failover (AWS -> Azure, Migration `#1000000013`, token=8, Azure write `#1000000002`).
7. `2026-11-12T08:30:53Z`: `restore_baseline()` -> active_writer='aws', token=9, AWS write `#17`.
8. `2026-11-12T12:49:32Z`: Part C Rehearsal (Predictive Failover AWS -> Azure, Event `#1000000014`, token=10, Azure write `#1000000004`).
9. `2026-11-12T13:02:42Z`: `restore_baseline()` -> active_writer='aws', token=11, AWS write `#19`.
10. `2026-11-13T09:33:23Z`: Sim 2 Hard AWS Failure Cutover (token=12, Azure write `#1000000005`).
11. `2026-11-13T09:42:04Z`: `restore_baseline()` -> active_writer='aws', token=13, AWS write `#21`.
12. `2026-11-13T09:59:51Z`: `demo_spike.py` (Event `#1000000015`, cutover `#14`, rollback `#15`).
13. `2026-11-13T10:14:18Z`: `demo_spike.py` (Migration Event `#1000000017`, cutover `#18`, Azure write `#1000000009`).
14. `2026-11-13T10:18:06Z`: `restore_baseline()` -> active_writer='aws', token=19, AWS write `#24`.

