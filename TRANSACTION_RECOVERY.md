# Cross-Region Transaction Recovery Architecture

## 1. Why Transaction Recovery is Required

In a multi-region cloud deployment (e.g., **AWS Mumbai `ap-south-1`** as primary and **AWS Singapore `ap-southeast-1`** as failover landing zone), operations often span multiple steps:

1. A business transaction begins in the primary region (e.g., updating a record from `PENDING` to `APPROVAL_STARTED`).
2. An unexpected infrastructure failure, node crash, or regional outage occurs on the Mumbai EC2 instance before the full approval operation completes.
3. Traffic fails over to the Singapore region, and the database read-replica is promoted or synced.

### The Problem
While asynchronous database replication may have replicated the intermediate record change to Singapore, the business operation itself never finished. If the system simply assumed the replicated state was complete, the business entity would remain stuck in an intermediate, incomplete state (e.g., `APPROVAL_STARTED`) indefinitely.

**Cross-Region Transaction Recovery** guarantees that unfinished, interrupted operations are detected after failover and compensated to restore consistent business state.

---

## 2. Separation of Concerns: Application State vs. Transaction State

A critical design principle of this architecture is the strict separation between **Application Business State** and **Transaction Journal State**:

| Dimension | Application State (`applications`) | Transaction State (`transaction_journal`) |
| :--- | :--- | :--- |
| **Purpose** | Reflects the domain lifecycle of the business entity. | Tracks the execution and operational lifecycle of the operation. |
| **Possible States** | `PENDING`<br>`APPROVAL_STARTED`<br>`APPROVED`<br>`REJECTED` | `IN_PROGRESS`<br>`COMMITTED`<br>`INTERRUPTED`<br>`ROLLED_BACK` |
| **Persistence** | Core domain table. | Audit & recovery journal table. |

### State Transition Matrix

```
Normal Operation Flow:
  Application:  [ PENDING ] ──────────► [ APPROVAL_STARTED ] ──────────► [ APPROVED ]
  Transaction:                           [ IN_PROGRESS ]      ──────────► [ COMMITTED ]

Interrupted Failure & Recovery Flow:
  Application:  [ PENDING ] ──────────► [ APPROVAL_STARTED ] ──(Region Crash)──► [ APPROVAL_STARTED ]
  Transaction:                           [ IN_PROGRESS ]      ───────────────►   [ INTERRUPTED ]
                                                                                        │
                                                                           (Recovery Service Runs)
                                                                                        │
  Application:  [ PENDING ] ◄──(Compensating Rollback)──────────────────────────────────┘
  Transaction:  [ ROLLED_BACK ]
```

---

## 3. PostgreSQL ACID Transactions for Local Atomicity

Within each region, every state transition is executed inside a single, atomic PostgreSQL transaction:

```sql
BEGIN;
  -- 1. Update business application record
  UPDATE applications
  SET status = 'APPROVED', updated_at = now()
  WHERE id = 1;

  -- 2. Update transaction journal entry
  UPDATE transaction_journal
  SET current_status = 'APPROVED', transaction_status = 'COMMITTED', completed_at = now()
  WHERE transaction_id = 'TXN-9F2B81A4';
COMMIT;
```

If any failure occurs before `COMMIT`, PostgreSQL automatically rolls back the entire database transaction, preventing partial or corrupt records.

---

## 4. What the Transaction Journal Stores

The `transaction_journal` table records all contextual metadata required to reconstruct and recover operations:

```sql
CREATE TABLE transaction_journal (
    id                  SERIAL PRIMARY KEY,
    transaction_id      VARCHAR(64)  NOT NULL UNIQUE,
    application_id      INTEGER      NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    operation           VARCHAR(50)  NOT NULL,
    previous_status     VARCHAR(30)  NOT NULL,
    current_status      VARCHAR(30)  NOT NULL,
    transaction_status  VARCHAR(30)  NOT NULL DEFAULT 'IN_PROGRESS'
                        CHECK (transaction_status IN ('IN_PROGRESS', 'COMMITTED', 'INTERRUPTED', 'ROLLED_BACK')),
    source_region       VARCHAR(50)  NOT NULL DEFAULT 'ap-south-1',
    details             TEXT,
    recovery_notes      TEXT,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    completed_at        TIMESTAMPTZ
);
```

- **`transaction_id`**: Unique UUID identifying the operation.
- **`previous_status`**: The consistent state to which the application must return if rolled back (e.g. `PENDING`).
- **`current_status`**: The state assigned when the operation began (e.g. `APPROVAL_STARTED`).
- **`transaction_status`**: Current journal state (`IN_PROGRESS`, `COMMITTED`, `INTERRUPTED`, `ROLLED_BACK`).
- **`source_region`**: Origin region where the transaction was started (e.g. `ap-south-1`).

---

## 5. How Interrupted Transactions are Detected

1. **Active Interruption Recording**: Regional monitoring and failover triggers mark active in-flight transactions as `INTERRUPTED` when an instance crash or heartbeat loss is detected.
2. **Post-Failover Journal Scan**: Upon traffic cutover to the Singapore landing zone, the autonomous recovery service queries:
   ```sql
   SELECT * FROM transaction_journal
   WHERE transaction_status IN ('IN_PROGRESS', 'INTERRUPTED');
   ```

---

## 6. How Compensating Rollback Works (Idempotency)

When recovery executes post-failover, PostgreSQL cannot rollback a transaction that was already committed in Mumbai and replicated to Singapore. Instead, the recovery service applies a **compensating business transaction**:

1. **Reads `previous_status`** from the journal (e.g., `PENDING`).
2. **Executes atomic update**:
   - `applications.status = transaction_journal.previous_status`
   - `transaction_journal.transaction_status = 'ROLLED_BACK'`
   - `transaction_journal.completed_at = now()`
   - `transaction_journal.recovery_notes = 'Autonomous cross-region recovery post-failover'`
3. **Idempotency Guarantee**:
   - `COMMITTED` transactions are **never** rolled back.
   - `ROLLED_BACK` transactions are **safely skipped** on subsequent runs.
   - Calling `/api/recovery/run` multiple times produces no side effects or data corruption.

---

## 7. Integration with Mumbai ⇄ Singapore Regional Failover

The recovery service is integrated with the existing 6-stage migration pipeline:

1. **`select_target`**: Singapore (`ap-southeast-1`) selected.
2. **`provision_infra`**: Infrastructure verified.
3. **`deploy_app`**: Container application staged.
4. **`verify_db_sync`**: DB sync confirmed.
5. **`health_check`**: Singapore canary verified.
6. **`redirect_traffic`**: Traffic redirected via Route 53 / active API switch.
7. **`recover_interrupted_transactions`**: Scans journal, recovers any interrupted in-flight transactions, and logs audit recovery notes.

---

## 8. Limitations & Engineering Boundaries

1. **Application-Level Recovery**:
   This is an application-level compensating journal mechanism. It is **not** a globally distributed 2-Phase Commit (2PC / XA) protocol.
2. **No Rollback of Committed Transactions**:
   A transaction that was already `COMMITTED` in Mumbai and replicated to Singapore is permanent and valid. It will not and should not be rolled back just because a regional failover occurred.
3. **Journal Dependency**:
   Recovery relies on atomic logging in the `transaction_journal` table. Only operations tracked in the journal can be compensated automatically.
