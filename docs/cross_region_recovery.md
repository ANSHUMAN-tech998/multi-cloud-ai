# Cross-Region Transition and Disaster Recovery Guide
*A Plain-Language Academic and Technical Reference for Project Demo & Viva*

---

## 1. Executive Summary & Core Definitions

In distributed cloud computing, **cross-region transition** (also known as *disaster recovery failover*) is the process of moving an entire running workload from a primary data center region (e.g., **AWS Mumbai - ap-south-1**) to a standby target region (e.g., **AWS Singapore - ap-southeast-1**) when the primary site experiences hardware failure, network degradation, or anomalous health spikes.

### Key Operational Scenarios:
1. **Planned Failover (Controlled Maintenance / Migration):**
   * Primary (Mumbai) is still fully healthy and accessible.
   * Ingress write traffic is cleanly halted or queued.
   * Replication lag is allowed to drain to exactly $0\text{ seconds}$ ($\text{RPO} = 0$).
   * Standby is promoted with zero data loss.
2. **Unplanned Outage (Disaster / Abrupt Failure):**
   * Primary (Mumbai) experiences sudden catastrophic failure, network partition, or power outage.
   * Standby promotes immediately.
   * Any WAL records generated on the primary that did not cross the regional link prior to the failure are lost ($\text{RPO} = \text{Replica Lag at crash time}$).

### Key Metrics Defined:
* **RPO (Recovery Point Objective):** The maximum acceptable amount of data loss measured in time. If replication lag is 2.3 seconds during an abrupt outage, the RPO loss is at most 2.3 seconds of un-replicated transactions.
* **RTO (Recovery Time Objective):** The total elapsed time from failure detection until the application is fully operational and accepting traffic in the standby region (dominated by the ~3–5 min RDS promotion window).
* **WAL (Write-Ahead Logging):** PostgreSQL's append-only transaction log. Changes are committed to the WAL before being written to disk table pages.
* **Replica Lag:** The time delay (or byte offset) between a transaction committed on the primary database and its replay on the standby replica.

---

## 2. Cross-Region Failover Architecture & Sequence

```mermaid
sequenceDiagram
    autonumber
    actor User as Client Browser (Storefront)
    participant Mon as Telemetry & ML Predictor
    participant Ctrl as Failover Controller
    participant PriDB as Mumbai Primary RDS (ap-south-1)
    participant SecDB as Singapore Standby RDS (ap-southeast-1)
    participant SecApp as Singapore App Container

    Note over Mon,PriDB: Normal Operation: Cron collects metrics, async WAL replication to Singapore
    PriDB-->>SecDB: Asynchronous WAL Streaming (Lag ~1-3s)

    Note over Mon: Latency > 200ms / Packet Loss > 20% -> Risk Score >= 80%
    Mon->>Ctrl: Trigger Failover Signal (Predictive Risk Threshold Exceeded)

    rect rgb(30, 40, 60)
        Note over Ctrl: Step 1 & 2: Pre-Checks & Target Verification [Implemented]
        Ctrl->>Ctrl: Debounce verification & check Kill-Switch flag
        Ctrl->>SecApp: Verify Singapore EC2 / Container Health
    end

    rect rgb(50, 40, 30)
        Note over Ctrl,SecDB: Step 3 & 4: Data Sync Check & Promotion Gate [Implemented / Gated]
        Ctrl->>SecDB: Query pg_last_xact_replay_timestamp() (Verify Lag <= 30s)
        SecDB-->>Ctrl: Lag = 2.4s (PASS)
        Ctrl->>SecDB: (Optional / Gated) Call boto3 promote_read_replica
        Note over SecDB: Standby restarts as standalone Primary (~3-5 mins)
    end

    rect rgb(30, 50, 40)
        Note over Ctrl,SecApp: Step 5 & 6: Transaction Recovery & Canary Probe [Implemented]
        Ctrl->>SecApp: Scan transaction_journal for INTERRUPTED entries
        SecApp->>SecDB: Resolve In-Flight Transactions (Atomic Replay)
        Ctrl->>SecApp: Canary Health Probe (GET /api/health)
        SecApp-->>Ctrl: 200 OK (DB Connected & Write-Ready)
    end

    rect rgb(40, 30, 60)
        Note over Ctrl,User: Step 7: Ingress Traffic Cutover [Implemented]
        Ctrl-->>User: Switch Active Endpoint to Singapore (http://56.10.122.151:8000)
        User->>SecApp: Route subsequent transactions to Singapore
    end
```

---

## 3. Step-by-Step Transition Lifecycle

Cross-region transition in this repository proceeds through 8 sequential stages, each tagged with its current implementation status:

```
[1. Failure Signal] ➔ [2. Decision & Debounce] ➔ [3. Pre-Checks] ➔ [4. DB Lag Gate] 
        ➔ [5. Replica Promotion] ➔ [6. App Reconnection] ➔ [7. Traffic Cutover] ➔ [8. Post-Verification]
```

### Stage 1: Failure Signal (Telemetry Spike) `[Implemented]`
* The `aws_metrics.py` cron job records hardware and network metrics (latency, packet loss, CPU, memory).
* The ML ensemble (Isolation Forest + KNN + XGBoost) calculates a failure probability exceeding the failover threshold (default: **80.00%**).

### Stage 2: Decision, Debounce & Safety Gates `[Implemented]`
* **Debounce Window:** Ensures transient network blips (lasting < 10 seconds) do not cause an expensive, premature failover.
* **Kill Switch / Maintenance Mode:** An administrator can toggle a kill-switch flag (`FAILOVER_KILL_SWITCH=true`) to suppress automatic failover during scheduled maintenance.

### Stage 3: Infrastructure Pre-Checks (`select_target`, `provision_infra`, `deploy_app`) `[Implemented]`
* Checks that the target cloud region (Singapore `ap-southeast-1`) is reachable and that the secondary EC2 container is active and ready.

### Stage 4: Replication Lag Verification (`verify_db_sync`) `[Implemented]`
* Queries `pg_last_xact_replay_timestamp()` and AWS CloudWatch `ReplicaLag`.
* **The Configurable Safety Limit Policy:**
  * If measured lag $\le \text{max\_acceptable\_lag\_seconds}$ (default: $30.0\text{s}$), the automated failover is approved.
  * If measured lag $> 30.0\text{s}$, automated promotion is **blocked/halted** to avoid large data loss. The system raises a `LagThresholdExceeded` alert and awaits manual operator intervention or confirmation override.

### Stage 5: RDS Replica Promotion (`promote_replica`) `[Gated / Phase 3 Planned]`
* The read replica is detached from Mumbai's replication stream using AWS RDS `promote_read_replica`.
* The database restarts as an independent, writable PostgreSQL master instance.

### Stage 6: Application Reconnection & Transaction Recovery (`recover_transactions`) `[Implemented]`
* The Singapore application server connects to the newly writable database.
* The recovery engine scans the `transaction_journal` table for operations in `APPROVAL_STARTED` or `IN_PROGRESS` status and reconciles them atomically.

### Stage 7: Ingress Traffic Cutover (`redirect_traffic`) `[Implemented]`
* User traffic is redirected to the Singapore application endpoint (`56.10.122.151:8000`).

### Stage 8: Post-Migration Verification (`health_check`) `[Implemented]`
* Performs a canary write test and synthetic health check to ensure end-to-end operational integrity.

---

## 4. What Happens to Data: Replication, WAL, Lag, and RPO/RTO

### Asynchronous WAL Streaming
In standard cross-region AWS RDS PostgreSQL:
1. When a client executes `COMMIT` in Mumbai, the transaction is written to the Mumbai WAL and local disk.
2. The primary database sends WAL records across AWS inter-region backbone fibers to Singapore asynchronously.
3. Singapore replays these WAL records into its local tables.

```
Mumbai Primary (WAL Generated) ---- [Async Network Flight ~50-100ms] ----> Singapore Replica (WAL Replayed)
```

### Understanding RPO (Recovery Point Objective)
Because replication is **asynchronous** (to avoid penalizing Mumbai write latency with 60ms cross-sea network round trips), the replica is always a few seconds behind:
$$\text{Data Loss Window (RPO)} = \text{Measured Replica Lag at Failure Instant}$$
* If lag is **1.8 seconds**, any transaction committed in Mumbai during those final 1.8 seconds that did not cross the network before Mumbai crashed is lost from the replica.
* The system enforces a strict 30-second cap: if lag > 30s, automated failover refuses to promote without explicit manual operator override.

### Understanding RTO (Recovery Time Objective)
The recovery time consists of:
1. Signal detection & debounce: ~10-15 seconds.
2. AWS RDS Promotion & DB reboot: ~3 to 5 minutes.
3. Transaction reconciliation & health check: ~5-10 seconds.
4. Total RTO: **roughly 3.5 to 5.5 minutes**.

### What Happens During the 3–5 Minute Promotion Window?
* While AWS RDS converts the replica into a standalone primary, the PostgreSQL engine is restarting and running crash recovery / WAL replay to make data consistent.
* During this window, the database is in `rebooting` or `modifying` status and **rejects all new write connections**.
* The frontend displays a graceful failover state or queues incoming requests until the promotion completes.

---

## 5. Irreversibility, Split-Brain, and Prevention

### Why is RDS Replica Promotion Irreversible?
When AWS RDS promotes a read replica:
* It permanently breaks the replication link between Mumbai and Singapore.
* The PostgreSQL timeline diverges (forks into a new Timeline ID).
* Singapore can **never** simply become a replica of Mumbai again without being completely re-created from a snapshot.

### What is Split-Brain?
**Split-Brain** occurs if both Mumbai and Singapore believe they are the active writable master at the same time:
* Mumbai accepts Write $A$ (e.g., Customer buys Item #101).
* Singapore accepts Write $B$ (e.g., Customer cancels Item #101).
* Because both databases are writing independently with no cross-sync, data becomes permanently corrupted and conflicting.

### How This Design Avoids Split-Brain:
1. **Strict Gate:** Singapore is maintained as a **read-only replica** (`pg_is_in_recovery() == true`) during normal operations.
2. **Explicit Promotion Trigger:** Singapore only accepts writes after an explicit promotion command.
3. **Safety Guard:** In this repository, `allow_rds_promotion` defaults to `False` unless explicitly authorized with credentials, preventing accidental dual-master creation.

---

## 6. Failback: Returning to Mumbai Afterwards

Once the Mumbai outage is resolved, how do we return traffic to Mumbai?

```
[1. Take Snapshot of Singapore] ➔ [2. Rebuild Mumbai as Read-Replica] ➔ [3. Sync WAL to 0s Lag] ➔ [4. Planned Maintenance Switchback]
```

### Step-by-Step Failback Procedure:
1. **Re-establish Replication in Reverse:**
   * You cannot simply turn old Mumbai back on. Old Mumbai has stale data and a diverged timeline.
   * Terminate the old Mumbai DB or recreate it as a **read-replica of Singapore**.
2. **Wait for Catch-Up:**
   * Allow Mumbai to stream WAL records from Singapore until `ReplicaLag == 0 seconds`.
3. **Planned Switchback (Zero Data Loss):**
   * Put application into a brief maintenance window.
   * Promote Mumbai back to Primary.
   * Re-point Singapore as replica of Mumbai.
   * Redirect user traffic back to Mumbai.

### Cost and Time Implications:
* **Time:** Recreating a cross-region read replica from a snapshot takes **30 to 60 minutes**.
* **Cost:** Cross-region data transfer charges ($0.02/GB) for snapshot restore and WAL replication, plus running both instances during sync.

---

## 7. Client-Side Switching vs Production Global Traffic Management

| Feature | This Student Project Demo | Enterprise Production System |
| :--- | :--- | :--- |
| **Routing Mechanism** | **Client-Side API Switching** (`localStorage` + React dynamic `BASE_URL`) | **DNS Failover** (Amazon Route 53) / **Anycast IP** (AWS Global Accelerator) |
| **How it Works** | Browser JavaScript catches 3 consecutive 5xx errors / timeout and flips `BASE_URL` to Singapore EC2 | Route 53 health-check probes endpoint; updates DNS A-records or ALIAS with 5-second TTL |
| **Scope of Switch** | Only affects active browser sessions in the local window | Affects all global users and mobile apps simultaneously |
| **Why We Use It Here** | Zero AWS DNS recurring charges, instantaneous local demonstration, zero reliance on external registrar or hosted zones | High availability, no client-side logic required, works with caching proxies |

---

## 8. Worked Numerical Example (Illustrative Scenario)

> **[Illustrative Demonstration Example]:** Heavy database activity on Mumbai storefront.
>
> 1. **$t = 0\text{s}$:** Network anomaly injected in Mumbai (Packet Loss = 35%, Latency = 450ms).
> 2. **$t = 5\text{s}$:** `aws_metrics.py` logs anomalous row. ML model scores risk at **94.20%** ($> 80\%$ gate).
> 3. **$t = 8\text{s}$:** Failover pipeline triggered. Target pre-checks verify Singapore EC2 is healthy.
> 4. **$t = 10\text{s}$:** Database sync check queries Singapore standby:
>    * `pg_last_xact_replay_timestamp()` reveals **Measured Lag = 2.3 seconds**.
>    * Safety check: $2.3\text{s} \le 30.0\text{s}$ threshold $\implies$ **APPROVED**.
> 5. **$t = 12\text{s}$ to $3\text{m } 45\text{s}$:** Replica promotion executed. Singapore restarts as master.
> 6. **$t = 3\text{m } 50\text{s}$:** Transaction recovery scans journal: 1 in-flight order recovered.
> 7. **$t = 3\text{m } 55\text{s}$:** Traffic cutover: Client browser receives Singapore endpoint (`56.10.122.151`).
>
> **Final Illustrative Metrics:**
> * **RPO:** $2.3\text{ seconds}$
> * **RTO:** $3\text{ minutes } 55\text{ seconds}$
> * **Data Consistency:** $100\%$ of journaled transactions reconciled.

---

## 9. Implementation Matrix: What Exists Now vs Phase 3 vs Production

| Component / Capability | Implemented in this Repo (Now) | Planned for Phase 3 | Production Standard |
| :--- | :--- | :--- | :--- |
| **Real Dual-Region EC2 Fleet** | ✅ Active (`3.109.208.42` & `56.10.122.151`) | Multi-cloud Azure/GCP nodes | Auto-scaling groups across 3+ AZs |
| **Live Metric Ingestion** | ✅ `aws_metrics.py` cron (5-min intervals) | Real-time WebSocket telemetry | CloudWatch Agent / Datadog daemon |
| **ML Risk Prediction** | ✅ Isolation Forest + KNN + XGBoost | Dynamic adaptive thresholding | Model retraining pipeline (MLflow/SageMaker) |
| **Replication Lag Measurement** | ✅ `pg_last_xact_replay_timestamp()` + CloudWatch | Automated historical lag forecasting | Continuous CloudWatch metric alarms |
| **RDS Promotion Script** | ✅ Gated script (`promote_replica.py`) | Automated trigger with lock table | Multi-AZ Automated RDS Aurora Global DB failover |
| **Transaction Journal & Recovery** | ✅ `transaction_journal` + atomic recovery engine | Multi-region distributed 2PC | Event-sourced Kafka / AWS DynamoDB Global Tables |
| **Traffic Redirection** | ✅ Client-side React endpoint switch | Reverse-proxy ingress redirection | Route 53 DNS ARC (Application Recovery Controller) |

---

## 10. Top 10 Viva & Examiner Questions and Short Answers

#### Q1: Why did you choose Asynchronous replication over Synchronous replication for cross-region RDS?
> **Answer:** Synchronous replication requires the primary to wait for an acknowledgment from Singapore on every single `COMMIT`. Across regions (Mumbai to Singapore round trip $\approx 60\text{ms}$), this would degrade application write throughput by over 80%. Asynchronous replication allows Mumbai to write at microsecond speeds while maintaining a low replication lag of 1–3 seconds.

#### Q2: What is the exact difference between RPO and RTO in your project?
> **Answer:** RPO is the data lost during disaster, which equals our replication lag at the crash moment (typically 1–3 seconds in an unplanned outage; 0 seconds in a planned migration). RTO is the total recovery time until Singapore is serving live traffic (typically 3–5 minutes, dominated by RDS promotion reboot).

#### Q3: What prevents your system from triggering false-alarm failovers during momentary network jitter?
> **Answer:** We employ a debounce window and ensemble agreement: the failure risk must persist across evaluation cycles, and the measured replication lag must be within safe bounds before any promotion action is taken.

#### Q4: Why can't you immediately switch traffic back to Mumbai after the Mumbai server recovers?
> **Answer:** Promoting Singapore created a diverged database timeline. Old Mumbai lacks the writes made to Singapore during the failover period. Mumbai must first be rebuilt as a read replica of Singapore and synchronized before a planned failback can occur.

#### Q5: What is "Split-Brain" and how does your architecture avoid it?
> **Answer:** Split-brain is when two databases accept conflicting writes simultaneously. Our system prevents this by strictly keeping the secondary in read-only standby mode (`pg_is_in_recovery() == true`) and requiring explicit authorization gates before promotion.

#### Q6: How does your Transaction Recovery Journal work?
> **Answer:** The application records critical business transactions in a `transaction_journal` table with states (`APPROVAL_STARTED`, `COMMITTED`, `INTERRUPTED`). When Singapore takes over, the recovery engine scans for non-committed entries and reconciles them before user traffic resumes.

#### Q7: Why does RDS replica promotion take 3 to 5 minutes?
> **Answer:** AWS RDS must detach the read replica, replay remaining WAL records in the pipeline to ensure consistency, promote the PostgreSQL engine to a new timeline, reconfigure storage parameters, and restart the database service.

#### Q8: What does your client-side endpoint switcher do?
> **Answer:** In our frontend, `api.js` dynamically manages `BASE_URL`. Upon failover, it switches the base URL from the Mumbai EC2 public IP to the Singapore EC2 public IP, enabling instant client diversion without requiring paid Route 53 routing policies.

#### Q9: What happens if replication lag is 45 seconds when Mumbai crashes?
> **Answer:** Our pipeline's `verify_db_sync` step checks the lag against our safety threshold (`max_acceptable_lag_seconds = 30.0s`). Since 45s exceeds 30s, automated failover is halted to prevent unacceptably high data loss, notifying human operators for manual intervention.

#### Q10: How does your ML ensemble improve upon simple threshold alerts?
> **Answer:** Simple threshold rules trigger on individual spikes (like a temporary batch CPU spike). Our ensemble combines Isolation Forest (unsupervised outlier detection) and KNN (distance from normal cluster) with an XGBoost classifier to distinguish benign load spikes from true systemic system degradation.

