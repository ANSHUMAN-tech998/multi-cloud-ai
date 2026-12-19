
import os
import sys
import logging
from datetime import datetime, timezone
from sqlalchemy.orm import Session

# Add backend directory to sys.path if running as standalone script
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.database import SessionLocal
from app.models import Prediction, CloudRegion, Instance
from app.services.migration_service import execute_failover_pipeline

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("migration_trigger")

FAILURE_THRESHOLD = float(os.getenv("FAILURE_THRESHOLD", "80.0"))
SOURCE_INSTANCE_ID = int(os.getenv("SOURCE_INSTANCE_ID", "1"))
SINGAPORE_REGION_CODE = os.getenv("TARGET_REGION_CODE", "ap-southeast-1")
ALLOW_RDS_PROMOTION = os.getenv("ALLOW_RDS_PROMOTION", "false").lower() in ("true", "1", "yes")
MAX_ACCEPTABLE_LAG_SECONDS = float(os.getenv("MAX_REPLICATION_LAG_SECONDS", "30.0"))


def main():
    logger.info("Initializing automated failover evaluation...")
    db: Session = SessionLocal()
    try:
        # 1. Fetch latest prediction for source instance
        latest_pred = (
            db.query(Prediction)
            .filter(Prediction.instance_id == SOURCE_INSTANCE_ID)
            .order_by(Prediction.timestamp.desc())
            .first()
        )

        if not latest_pred:
            logger.warning("No predictions found for source instance %s. Run run_predictions.py first.", SOURCE_INSTANCE_ID)
            return

        failure_prob = float(latest_pred.failure_probability)
        logger.info(
            "Latest prediction for instance %s: %.2f%% (%s) at %s",
            SOURCE_INSTANCE_ID,
            failure_prob,
            latest_pred.risk_level,
            latest_pred.timestamp
        )

        if failure_prob < FAILURE_THRESHOLD:
            logger.info("Failure probability (%.2f%%) is below threshold (%.2f%%) — no migration triggered.", failure_prob, FAILURE_THRESHOLD)
            return

        logger.warning(
            "CRITICAL ALERT: Failure threshold exceeded (%.2f%% >= %.2f%%) — initiating failover pipeline.",
            failure_prob,
            FAILURE_THRESHOLD
        )

        # 2. Resolve target region ID
        target_region = db.query(CloudRegion).filter(CloudRegion.region_code == SINGAPORE_REGION_CODE).first()
        target_region_id = target_region.id if target_region else None

        # 3. Execute genuine 8-stage failover pipeline
        logger.info(
            "Executing failover pipeline: source_instance=%s, target_region=%s, allow_rds_promotion=%s, max_lag=%.2fs",
            SOURCE_INSTANCE_ID,
            SINGAPORE_REGION_CODE,
            ALLOW_RDS_PROMOTION,
            MAX_ACCEPTABLE_LAG_SECONDS
        )

        event = execute_failover_pipeline(
            db=db,
            source_instance_id=SOURCE_INSTANCE_ID,
            target_region_id=target_region_id,
            allow_rds_promotion=ALLOW_RDS_PROMOTION,
            max_acceptable_lag_seconds=MAX_ACCEPTABLE_LAG_SECONDS,
        )

        logger.info("Migration Event ID: %s | Final Status: %s", event.id, event.status)
        for step in event.steps:
            logger.info("  [%s] %s: %s", step.status.upper(), step.step_name, step.details)

        if event.status == "completed":
            logger.info("Failover and transaction recovery completed successfully.")
        else:
            logger.error("Failover halted or failed at one of the validation stages. Check migration step details.")

    finally:
        db.close()


if __name__ == "__main__":
    main()