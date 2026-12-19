"""
Database Failover & Health Management Service for Multi-Cloud-AI.

Monitors AWS RDS and Azure PostgreSQL availability, executes resilient automatic failover,
and coordinates scheduled synchronization and failback.

Key Features:
1. Anti-Flapping & Repeated Failure Detection: Configurable consecutive failure threshold (default 3)
   prevents premature failover on a single transient timeout.
2. Verified Target Reachability: Confirms Azure is healthy and responsive before initiating failover.
3. Connection Pool Eviction: Safely disposes SQLAlchemy connection pools on state transition so
   no stale TCP sockets linger.
4. Active Writer Coordination: Seamlessly integrates with ClusterCoordinator and dynamic sessionmaker.
5. Scheduled Synchronization: Runs AWS-to-Azure replication every 5 minutes with strict single-writer guards.
6. Failover & Failback Audit Trail: Logs all events with timestamps and diagnostics.
"""

import os
import time
import asyncio
import logging
import urllib.request
import urllib.error
from typing import Dict, Any, Optional, Tuple, List
from datetime import datetime, timezone
from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.services.cluster_coordinator import coordinator, WriterRole, ClusterState
from app.services.database_sync import execute_sync_aws_to_azure
from app.services.reconciliation import execute_failback_reconciliation

logger = logging.getLogger("app.failover_manager")


def is_spike_metric(m) -> bool:
    """Detects whether a telemetry metric row carries an artificial demo spike signature."""
    if not m:
        return False
    try:
        cpu = float(getattr(m, "cpu_utilization", 0.0) or 0.0)
        lat = float(getattr(m, "latency_ms", 0.0) or 0.0)
        loss = float(getattr(m, "packet_loss_percent", 0.0) or 0.0)
        return (lat >= 500.0) or (loss >= 50.0) or (cpu >= 90.0)
    except Exception:
        return False


class FailoverManager:
    """
    Manages database health monitoring, failover transitions, and scheduled synchronization.
    """

    def __init__(self, aws_engine: Optional[Engine] = None, azure_engine: Optional[Engine] = None):
        self._aws_engine = aws_engine
        self._azure_engine = azure_engine

        # Configuration thresholds
        self.consecutive_failure_threshold = int(os.getenv("FAILOVER_CONSECUTIVE_FAILURES", "3"))
        self.check_interval_seconds = float(os.getenv("FAILOVER_CHECK_INTERVAL_SECONDS", "10.0"))
        self.check_timeout_seconds = float(os.getenv("FAILOVER_TIMEOUT_SECONDS", "4.0"))
        self.failback_healthy_threshold = int(os.getenv("FAILBACK_CONSECUTIVE_SUCCESSES", "6"))
        self.failback_cooldown_seconds = float(os.getenv("FAILBACK_COOLDOWN_SECONDS", "60.0"))
        self.auto_failback_enabled = os.getenv("ENABLE_AUTO_FAILBACK", "false").strip().lower() == "true"
        self.sync_interval_seconds = int(os.getenv("SYNC_INTERVAL_SECONDS", "300")) # 5 minutes
        self.enable_sync_scheduler = os.getenv("ENABLE_SYNC_SCHEDULER", "true").strip().lower() == "true"
        self.enable_failover_monitor = os.getenv("ENABLE_FAILOVER_MONITOR", "false").strip().lower() == "true"
        self.enable_migration_pipeline = os.getenv("ENABLE_MIGRATION_PIPELINE", "false").strip().lower() == "true"
        self.aws_backend_url = os.getenv("AWS_BACKEND_URL", "http://13.234.199.70:8000").rstrip("/")

        # Dual-signal failover monitor state (Azure host only)
        self.consecutive_dual_failures = 0
        self.failover_triggered = False

        # Runtime health state
        self.consecutive_aws_failures = 0
        self.consecutive_aws_successes = 0
        self.last_aws_check_time: Optional[float] = None
        self.last_aws_latency_ms: Optional[float] = None
        self.last_aws_healthy: bool = True
        self.last_aws_error: Optional[str] = None

        self.last_azure_check_time: Optional[float] = None
        self.last_azure_latency_ms: Optional[float] = None
        self.last_azure_healthy: bool = True
        self.last_azure_error: Optional[str] = None

        # Failover / Failback tracking
        self.failover_history: List[Dict[str, Any]] = []
        self.last_failover_time: Optional[float] = None
        self.last_failover_reason: Optional[str] = None
        self.last_failback_time: Optional[float] = None

        self._scheduler_running = False
        self._monitor_task = None
        self._sync_task = None
        self._pipeline_task = None

    def set_engines(self, aws_engine: Engine, azure_engine: Engine):
        self._aws_engine = aws_engine
        self._azure_engine = azure_engine

    def check_aws_backend_health(self) -> Tuple[bool, Optional[float], Optional[str]]:
        """
        Queries AWS backend HTTP /health endpoint with a 4s timeout.
        """
        t0 = time.time()
        url = f"{self.aws_backend_url}/health"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "AzureFailoverMonitor/1.0"})
            with urllib.request.urlopen(req, timeout=self.check_timeout_seconds) as resp:
                lat = round((time.time() - t0) * 1000, 2)
                if resp.status == 200:
                    return True, lat, None
                return False, lat, f"HTTP {resp.status}"
        except Exception as e:
            lat = round((time.time() - t0) * 1000, 2)
            return False, lat, str(e)

    def check_aws_health(self) -> Tuple[bool, Optional[float], Optional[str]]:
        """
        Executes a lightweight query on AWS RDS with timeout to evaluate health and latency.
        """
        if not self._aws_engine:
            return False, None, "AWS engine is not configured."

        t0 = time.time()
        try:
            with self._aws_engine.connect() as conn:
                conn.execution_options(timeout=self.check_timeout_seconds).execute(text("SELECT 1;"))
            latency_ms = round((time.time() - t0) * 1000, 2)
            self.last_aws_healthy = True
            self.last_aws_latency_ms = latency_ms
            self.last_aws_check_time = time.time()
            self.last_aws_error = None
            self.consecutive_aws_failures = 0
            self.consecutive_aws_successes += 1
            return True, latency_ms, None
        except Exception as e:
            latency_ms = round((time.time() - t0) * 1000, 2)
            err = str(e)
            self.last_aws_healthy = False
            self.last_aws_latency_ms = latency_ms
            self.last_aws_check_time = time.time()
            self.last_aws_error = err
            self.consecutive_aws_failures += 1
            self.consecutive_aws_successes = 0
            return False, latency_ms, err

    def check_azure_health(self) -> Tuple[bool, Optional[float], Optional[str]]:
        """
        Executes a lightweight query on Azure PostgreSQL with timeout to evaluate health and latency.
        """
        if not self._azure_engine:
            return False, None, "Azure engine is not configured."

        t0 = time.time()
        try:
            with self._azure_engine.connect() as conn:
                conn.execution_options(timeout=self.check_timeout_seconds).execute(text("SELECT 1;"))
            latency_ms = round((time.time() - t0) * 1000, 2)
            self.last_azure_healthy = True
            self.last_azure_latency_ms = latency_ms
            self.last_azure_check_time = time.time()
            self.last_azure_error = None
            return True, latency_ms, None
        except Exception as e:
            latency_ms = round((time.time() - t0) * 1000, 2)
            err = str(e)
            self.last_azure_healthy = False
            self.last_azure_latency_ms = latency_ms
            self.last_azure_check_time = time.time()
            self.last_azure_error = err
            return False, latency_ms, err

    def get_active_database_name(self) -> str:
        """
        Returns 'aws' or 'azure' from the authoritative coordinator.
        """
        return coordinator.get_active_writer()

    def get_active_engine(self) -> Engine:
        """
        Returns the SQLAlchemy Engine for the active writer database.
        """
        if coordinator.is_azure_writer():
            if not self._azure_engine:
                raise RuntimeError("Active database is Azure, but azure_engine is None.")
            return self._azure_engine
        return self._aws_engine or self._azure_engine

    def trigger_failover(self, reason: str) -> Dict[str, Any]:
        """
        Performs application failover to Azure.
        """
        logger.warning(f"[FAILOVER TRIGGERED] Reason: {reason}")

        # 1. Verify Azure is reachable
        az_healthy, az_lat, az_err = self.check_azure_health()
        if not az_healthy:
            msg = f"Failover aborted: Azure PostgreSQL is not reachable ({az_err}). Cannot safely failover."
            logger.critical(f"[FAILOVER ABORTED] {msg}")
            return {"status": "aborted", "reason": msg}

        # 2. Update cluster coordination record
        res = coordinator.trigger_failover_to_azure(reason=reason)

        # 3. Dispose AWS connection pool to clear lingering broken sockets
        if self._aws_engine:
            try:
                self._aws_engine.dispose()
                logger.info("AWS engine connection pool disposed.")
            except Exception as e:
                logger.warning(f"Error disposing AWS engine pool: {e}")

        # 4. Record event
        now_iso = datetime.now(timezone.utc).isoformat()
        self.last_failover_time = time.time()
        self.last_failover_reason = reason
        event = {
            "event_type": "FAILOVER",
            "from_db": "aws",
            "to_db": "azure",
            "reason": reason,
            "timestamp": now_iso,
            "fence_token": res.get("fence_token")
        }
        self.failover_history.append(event)

        logger.warning(f"[FAILOVER COMPLETE] Application database successfully switched to AZURE. Fence token: {res.get('fence_token')}")
        return {
            "status": "success",
            "active_database": "azure",
            "reason": reason,
            "event": event
        }

    def trigger_failback(self, dry_run: bool = False) -> Dict[str, Any]:
        """
        Performs safe reconciliation and switches active writer back to AWS.
        """
        logger.warning(f"[FAILBACK TRIGGERED] Initiating Azure-to-AWS reconciliation (dry_run={dry_run}).")

        # 1. Verify AWS is healthy
        aws_healthy, aws_lat, aws_err = self.check_aws_health()
        if not aws_healthy:
            return {"status": "failed", "reason": f"AWS RDS is not healthy: {aws_err}"}

        # 2. Check cooldown if not manual
        if self.last_failover_time and (time.time() - self.last_failover_time) < self.failback_cooldown_seconds:
            remaining = int(self.failback_cooldown_seconds - (time.time() - self.last_failover_time))
            logger.info(f"Failback within cooldown window ({remaining}s remaining). Proceeding with manual override.")

        # 3. Execute reconciliation
        res = execute_failback_reconciliation(
            aws_engine=self._aws_engine,
            azure_engine=self._azure_engine,
            dry_run=dry_run
        )

        if res.get("status") == "success":
            # Dispose Azure pool to ensure clean connection state
            if self._azure_engine:
                try:
                    self._azure_engine.dispose()
                except Exception:
                    pass

            now_iso = datetime.now(timezone.utc).isoformat()
            self.last_failback_time = time.time()
            event = {
                "event_type": "FAILBACK",
                "from_db": "azure",
                "to_db": "aws",
                "rows_reconciled": res.get("rows_reconciled", 0),
                "timestamp": now_iso
            }
            self.failover_history.append(event)

        return res

    def trigger_sync(self, apply_changes: bool = True, triggered_by: str = "manual") -> Dict[str, Any]:
        """
        Runs on-demand AWS-to-Azure synchronization.
        """
        return execute_sync_aws_to_azure(
            aws_engine=self._aws_engine,
            azure_engine=self._azure_engine,
            apply_changes=apply_changes,
            triggered_by=triggered_by
        )

    def evaluate_health_and_failover(self):
        """
        Evaluates health of AWS and triggers automatic failover if threshold exceeded.
        Dual-signal failover runs ONLY on the designated failover monitor host (Azure).
        """
        # Always update local database health telemetry
        aws_rds_ok, aws_rds_lat, aws_rds_err = self.check_aws_health()
        az_ok, az_lat, az_err = self.check_azure_health()

        if not self.enable_failover_monitor:
            return

        active = self.get_active_database_name()
        # One failover only, no flapping, manual reset required
        if active == "azure" or self.failover_triggered:
            return

        # Dual signal check: AWS backend HTTP /health AND AWS RDS connectivity
        aws_backend_ok, aws_backend_lat, aws_backend_err = self.check_aws_backend_health()

        if (not aws_backend_ok) and (not aws_rds_ok):
            self.consecutive_dual_failures += 1
            logger.warning(
                f"[FAILOVER MONITOR] AWS dual-signal failure streak ({self.consecutive_dual_failures}/{self.consecutive_failure_threshold}): "
                f"EC2 Backend: {aws_backend_err} | RDS: {aws_rds_err}"
            )

            if self.consecutive_dual_failures >= self.consecutive_failure_threshold:
                self.failover_triggered = True
                reason = (
                    f"AWS failed: 3 consecutive dual-signal failures of both EC2 backend ({aws_backend_err}) "
                    f"and RDS database ({aws_rds_err})"
                )
                logger.critical(f"[FAILOVER TRIGGERED] {reason}")

                # Try one last sync if RDS is reachable, otherwise log estimated data-loss window
                rds_reachable, _, _ = self.check_aws_health()
                if rds_reachable:
                    logger.info("[FAILOVER] RDS is reachable; attempting final pre-failover sync...")
                    try:
                        self.trigger_sync(apply_changes=True, triggered_by="failover_final_sync")
                    except Exception as sync_e:
                        logger.error(f"[FAILOVER] Final pre-failover sync failed: {sync_e}")
                else:
                    last_sync = coordinator.get_last_successful_sync()
                    window_str = "unknown"
                    if last_sync and last_sync.get("completed_at"):
                        try:
                            comp_dt = datetime.fromisoformat(last_sync["completed_at"])
                            diff = max(0, int((datetime.now(timezone.utc) - comp_dt).total_seconds()))
                            window_str = f"{diff} seconds ({round(diff/60, 1)} minutes)"
                        except Exception:
                            pass
                    logger.warning(
                        f"[FAILOVER DATA LOSS WINDOW] RDS is unreachable from Azure. "
                        f"Estimated data-loss window: {window_str} since last successful sync."
                    )

                # Phase C2: Emergency cut-over (steps c to e, audited in migration_events)
                try:
                    from app.services.cross_cloud_migration import execute_hard_failure_cutover
                    execute_hard_failure_cutover(
                        source_instance_id=1,
                        target_region_id=2,
                        reason=reason,
                        data_loss_window=window_str
                    )
                except Exception as cut_err:
                    logger.error(f"[FAILOVER CUTOVER ERROR] {cut_err}")
                    self.trigger_failover(reason=reason)
        else:
            if self.consecutive_dual_failures > 0:
                logger.info(
                    f"[FAILOVER MONITOR] Dual-signal streak reset. "
                    f"Backend healthy={aws_backend_ok}, RDS healthy={aws_rds_ok}"
                )
            self.consecutive_dual_failures = 0

    async def _health_monitor_loop(self):
        """
        Background async loop that polls database health and failover monitor every 10 seconds.
        """
        logger.info(f"[HEALTH MONITOR] Started database health monitoring (interval={self.check_interval_seconds}s, monitor_enabled={self.enable_failover_monitor}).")
        while self._scheduler_running:
            try:
                self.evaluate_health_and_failover()
            except Exception as e:
                logger.error(f"[HEALTH MONITOR ERROR] {e}")
            await asyncio.sleep(self.check_interval_seconds)

    async def _sync_scheduler_loop(self):
        """
        Background async loop that executes 5-minute AWS-to-Azure synchronization.
        """
        logger.info(f"[SYNC SCHEDULER] Started AWS-to-Azure replication scheduler (interval={self.sync_interval_seconds}s).")
        # Initial sleep before first scheduled sync
        await asyncio.sleep(min(60, self.sync_interval_seconds))

        while self._scheduler_running:
            try:
                active = self.get_active_database_name()
                if active == "aws":
                    logger.info("[SCHEDULED SYNC] Running 5-minute scheduled AWS-to-Azure synchronization...")
                    loop = asyncio.get_event_loop()
                    await loop.run_in_executor(
                        None,
                        execute_sync_aws_to_azure,
                        self._aws_engine,
                        self._azure_engine,
                        True,
                        "scheduler_5min"
                    )
                else:
                    logger.info("[SCHEDULED SYNC] Skipped: Active writer is Azure during failover.")
            except Exception as e:
                logger.error(f"[SCHEDULED SYNC ERROR] {e}")

            await asyncio.sleep(self.sync_interval_seconds)

    async def _migration_pipeline_loop(self):
        """
        Background async loop executing 5-minute telemetry -> ML failure prediction -> migration pipeline on Azure.
        """
        logger.info(f"[MIGRATION PIPELINE] Started 5-minute pipeline loop (enabled={self.enable_migration_pipeline}).")
        # Brief initial sleep so application startup finishes
        await asyncio.sleep(15)

        while self._scheduler_running:
            try:
                loop = asyncio.get_event_loop()
                await loop.run_in_executor(None, self._execute_migration_pipeline_cycle)
            except Exception as e:
                logger.error(f"[MIGRATION PIPELINE ERROR] {e}")

            await asyncio.sleep(self.sync_interval_seconds)

    def _execute_migration_pipeline_cycle(self):
        """
        Synchronous worker for one 5-minute predictive migration pipeline cycle.
        """
        from app.database import SessionLocal
        from app.ml.predictor import predict_failure, predict_security
        from app.models import Metric, Prediction, Alert, Instance
        from app.cloud.azure_telemetry import collect_azure_telemetry
        from app.services.cross_cloud_migration import execute_cross_cloud_migration

        active_writer = coordinator.get_active_writer()
        logger.info(f"[PIPELINE CYCLE] Executing pipeline cycle. Active writer: {active_writer}...")

        with SessionLocal() as db:
            inst = db.query(Instance).filter(Instance.id == 1).first()
            current_region_id = inst.region_id if inst else 1

            metrics_data = None
            if current_region_id == 2 or active_writer == "azure":
                az_sample = collect_azure_telemetry()
                now_utc = datetime.now(timezone.utc)
                metric_row = Metric(
                    instance_id=1,
                    timestamp=now_utc,
                    cpu_utilization=az_sample["cpu_utilization"],
                    memory_utilization=az_sample["memory_utilization"],
                    disk_utilization=az_sample["disk_utilization"],
                    network_in_mbps=az_sample["network_in_mbps"],
                    network_out_mbps=az_sample["network_out_mbps"],
                    latency_ms=az_sample["latency_ms"],
                    packet_loss_percent=az_sample["packet_loss_percent"],
                )
                db.add(metric_row)
                db.commit()
                metrics_data = az_sample

                # Update latest_organic_metrics snapshot with Azure telemetry
                try:
                    db.execute(text("""
                        INSERT INTO latest_organic_metrics (
                            instance_id, "timestamp", cpu_utilization, memory_utilization,
                            disk_utilization, network_in_mbps, network_out_mbps,
                            latency_ms, packet_loss_percent, updated_at
                        )
                        VALUES (:iid, :ts, :cpu, :mem, :disk, :nin, :nout, :lat, :loss, now())
                        ON CONFLICT (instance_id) DO UPDATE SET
                            "timestamp" = EXCLUDED."timestamp",
                            cpu_utilization = EXCLUDED.cpu_utilization,
                            memory_utilization = EXCLUDED.memory_utilization,
                            disk_utilization = EXCLUDED.disk_utilization,
                            network_in_mbps = EXCLUDED.network_in_mbps,
                            network_out_mbps = EXCLUDED.network_out_mbps,
                            latency_ms = EXCLUDED.latency_ms,
                            packet_loss_percent = EXCLUDED.packet_loss_percent,
                            updated_at = now();
                    """), {
                        "iid": 1,
                        "ts": now_utc,
                        "cpu": az_sample["cpu_utilization"],
                        "mem": az_sample["memory_utilization"],
                        "disk": az_sample["disk_utilization"],
                        "nin": az_sample["network_in_mbps"],
                        "nout": az_sample["network_out_mbps"],
                        "lat": az_sample["latency_ms"],
                        "loss": az_sample["packet_loss_percent"]
                    })
                    db.commit()
                except Exception as az_snap_err:
                    logger.debug(f"Azure organic snapshot notice: {az_snap_err}")
            else:
                from sqlalchemy import desc
                latest_m = (
                    db.query(Metric)
                    .filter(Metric.instance_id == 1)
                    .order_by(desc(Metric.timestamp))
                    .first()
                )
                if not latest_m:
                    return

                # Gate T1.2: Demo spike as a temporary overlay
                # Spike affects risk score only for next pipeline cycle(s), at most 10 minutes.
                # If older than 10 minutes OR if cluster was restored (last_failback_at >= spike.timestamp),
                # read organic telemetry instead.
                if is_spike_metric(latest_m):
                    now_utc = datetime.now(timezone.utc)
                    ts = latest_m.timestamp
                    if ts.tzinfo is None:
                        ts = ts.replace(tzinfo=timezone.utc)
                    spike_age_seconds = (now_utc - ts).total_seconds()

                    coord_state = coordinator.get_cluster_state()
                    last_fb = coord_state.get("last_failback_at")
                    restored_after_spike = False
                    if last_fb:
                        if isinstance(last_fb, str):
                            try:
                                last_fb_dt = datetime.fromisoformat(last_fb.replace('Z', '+00:00'))
                            except Exception:
                                last_fb_dt = None
                        else:
                            last_fb_dt = last_fb
                        if last_fb_dt and last_fb_dt >= ts:
                            restored_after_spike = True

                    if spike_age_seconds > 600.0 or restored_after_spike:
                        logger.info(
                            f"[PIPELINE OVERLAY] Demo spike overlay expired (age: {round(spike_age_seconds, 1)}s, "
                            f"restored: {restored_after_spike}). Falling back to latest organic telemetry."
                        )
                        organic_m = (
                            db.query(Metric)
                            .filter(
                                Metric.instance_id == 1,
                                (Metric.packet_loss_percent < 50.0) | (Metric.packet_loss_percent == None),
                                (Metric.latency_ms < 500.0) | (Metric.latency_ms == None),
                                (Metric.cpu_utilization < 90.0) | (Metric.cpu_utilization == None)
                            )
                            .order_by(desc(Metric.timestamp))
                            .first()
                        )
                        if organic_m:
                            latest_m = organic_m

                metrics_data = {
                    "cpu_utilization": float(latest_m.cpu_utilization or 1.5),
                    "memory_utilization": float(latest_m.memory_utilization or 40.0),
                    "disk_utilization": float(latest_m.disk_utilization or 20.0),
                    "network_in_mbps": float(latest_m.network_in_mbps or 0.5),
                    "network_out_mbps": float(latest_m.network_out_mbps or 0.5),
                    "latency_ms": float(latest_m.latency_ms or 3.0),
                    "packet_loss_percent": float(latest_m.packet_loss_percent or 0.0),
                }

            failure_result = predict_failure(metrics_data)
            fail_prob = float(failure_result["failure_probability"])
            risk_level = failure_result["risk_level"]

            pred_row = Prediction(
                instance_id=1,
                timestamp=datetime.now(timezone.utc),
                failure_probability=fail_prob,
                risk_level=risk_level,
                model_version="xgb_ensemble_v1",
                iso_anomaly_score=failure_result.get("iso_anomaly_score"),
                knn_anomaly_score=failure_result.get("knn_anomaly_score"),
                input_cpu=metrics_data.get("cpu_utilization"),
                input_memory=metrics_data.get("memory_utilization"),
                input_latency=metrics_data.get("latency_ms"),
                input_packet_loss=metrics_data.get("packet_loss_percent"),
            )
            db.add(pred_row)
            db.commit()

            security_res = predict_security(metrics_data)
            if security_res.get("is_suspicious"):
                db.add(Alert(
                    instance_id=1,
                    alert_type="security",
                    severity="warning",
                    description=f"KNN detector flagged anomalous activity: raw={security_res.get('raw_label')}",
                    detected_at=datetime.now(timezone.utc),
                ))
                db.commit()

            FAILURE_THRESHOLD = 80.0
            if fail_prob >= FAILURE_THRESHOLD and active_writer == "aws":
                logger.warning(
                    f"[PIPELINE TRIGGER] Failure probability {fail_prob}% breached threshold ({FAILURE_THRESHOLD}%)! "
                    f"Initiating AWS -> Azure cross-cloud migration..."
                )
                execute_cross_cloud_migration(
                    db=db,
                    source_instance_id=1,
                    target_region_id=2,
                    failure_probability=fail_prob
                )

    def start_background_tasks(self):
        """
        Starts the health monitor, sync scheduler, and migration pipeline loops.
        """
        if self._scheduler_running:
            return
        self._scheduler_running = True
        try:
            loop = asyncio.get_running_loop()
            self._monitor_task = loop.create_task(self._health_monitor_loop())
            if self.enable_sync_scheduler:
                self._sync_task = loop.create_task(self._sync_scheduler_loop())
                logger.info("Background sync scheduler task started.")
            else:
                logger.info("Background sync scheduler task disabled on this host.")

            if self.enable_migration_pipeline:
                self._pipeline_task = loop.create_task(self._migration_pipeline_loop())
                logger.info("Background migration pipeline task started.")
            else:
                logger.info("Background migration pipeline task disabled on this host.")

            logger.info(f"Background health monitor started (failover_monitor={self.enable_failover_monitor}).")
        except RuntimeError:
            logger.info("No running event loop; background tasks will be scheduled on application startup.")

    def stop_background_tasks(self):
        """
        Stops background tasks gracefully.
        """
        self._scheduler_running = False
        if self._monitor_task:
            self._monitor_task.cancel()
        if self._sync_task:
            self._sync_task.cancel()
        if self._pipeline_task:
            self._pipeline_task.cancel()
        logger.info("Background health monitor, sync scheduler, and migration pipeline stopped.")

    def get_cluster_status(self) -> Dict[str, Any]:
        """
        Aggregates comprehensive cluster status for monitoring APIs.
        """
        # Run health checks if stale (> 10s)
        now = time.time()
        if not self.last_aws_check_time or (now - self.last_aws_check_time) > 10:
            self.check_aws_health()
        if not self.last_azure_check_time or (now - self.last_azure_check_time) > 10:
            self.check_azure_health()

        coord_state = coordinator.get_cluster_state()
        last_sync = coordinator.get_last_successful_sync()

        # Calculate replication lag in seconds since last successful sync
        replication_lag_seconds = None
        if last_sync and last_sync.get("completed_at"):
            try:
                comp_dt = datetime.fromisoformat(last_sync["completed_at"])
                replication_lag_seconds = max(0, int((datetime.now(timezone.utc) - comp_dt).total_seconds()))
            except Exception:
                pass

        active_db = self.get_active_database_name()

        # Determine overall system health label
        if active_db == "aws" and self.last_aws_healthy:
            overall_status = "Healthy"
        elif active_db == "azure" and self.last_azure_healthy:
            overall_status = "Failover active"
        elif coord_state.get("cluster_state") == ClusterState.RECONCILING:
            overall_status = "Recovering"
        else:
            overall_status = "Degraded"

        return {
            "overall_status": overall_status,
            "active_database": active_db,
            "cluster_state": coord_state.get("cluster_state", "NORMAL"),
            "fence_token": coord_state.get("fence_token", 1),
            "aws": {
                "healthy": self.last_aws_healthy,
                "latency_ms": self.last_aws_latency_ms,
                "consecutive_failures": self.consecutive_aws_failures,
                "consecutive_successes": self.consecutive_aws_successes,
                "last_check_time": datetime.fromtimestamp(self.last_aws_check_time, timezone.utc).isoformat() if self.last_aws_check_time else None,
                "last_error": self.last_aws_error,
                "role": "primary" if active_db == "aws" else "standby"
            },
            "azure": {
                "healthy": self.last_azure_healthy,
                "latency_ms": self.last_azure_latency_ms,
                "last_check_time": datetime.fromtimestamp(self.last_azure_check_time, timezone.utc).isoformat() if self.last_azure_check_time else None,
                "last_error": self.last_azure_error,
                "role": "active_writer" if active_db == "azure" else "standby"
            },
            "synchronization": {
                "interval_seconds": self.sync_interval_seconds,
                "last_successful_sync": last_sync.get("completed_at") if last_sync else None,
                "last_sync_duration_ms": last_sync.get("duration_ms") if last_sync else None,
                "last_sync_rows": last_sync.get("rows_processed") if last_sync else 0,
                "replication_lag_seconds": replication_lag_seconds,
                "sync_guard_active": active_db == "azure",
            },
            "failover": {
                "failure_threshold": self.consecutive_failure_threshold,
                "last_failover_at": coord_state.get("last_failover_at"),
                "last_failover_reason": coord_state.get("last_failover_reason"),
                "last_failback_at": coord_state.get("last_failback_at"),
                "failover_count": len(self.failover_history)
            }
        }


# Global failover manager singleton
failover_manager = FailoverManager()

try:
    from app.database import aws_engine, azure_engine
    failover_manager.set_engines(aws_engine, azure_engine)
except Exception:
    pass
