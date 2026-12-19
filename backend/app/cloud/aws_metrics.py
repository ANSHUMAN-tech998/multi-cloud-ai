import os
from dotenv import load_dotenv

load_dotenv()
import socket
import time

try:
    import boto3
except ImportError:
    boto3 = None

try:
    import psycopg2
except ImportError:
    psycopg2 = None

from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

# ---------------------------------------------------------------
# Configuration: everything region-specific comes from environment
# variables (set in /home/ec2-user/.env on each EC2).
#
# Required:  INSTANCE_ID, DATABASE_URL (the same one the app uses)
# Optional:  REGION, REGION_DISPLAY_NAME, INSTANCE_TYPE, INSTANCE_ROLE,
#            LATENCY_CHECK_HOST, LATENCY_CHECK_PORT
# ---------------------------------------------------------------


def _normalise_db_url(url):
    """Turn a SQLAlchemy-style URL (postgresql+psycopg://...) into a
    plain libpq URI (postgresql://...) that psycopg2 accepts."""
    if url and "://" in url:
        scheme, rest = url.split("://", 1)
        url = scheme.split("+", 1)[0] + "://" + rest
    return url


INSTANCE_ID = os.getenv("INSTANCE_ID")
REGION = os.getenv("REGION", "ap-south-1")
if not REGION or REGION in ("aws", "azure", "local"):
    REGION = "ap-south-1"
REGION_DISPLAY_NAME = os.getenv("REGION_DISPLAY_NAME", REGION)
INSTANCE_TYPE = os.getenv("INSTANCE_TYPE", "t3.micro")
INSTANCE_ROLE = os.getenv("INSTANCE_ROLE", "primary")

PERIOD_SECONDS = 300
HOURS_TO_FETCH = 1


def resolve_instance_id_and_region():
    global INSTANCE_ID, REGION
    if not REGION or REGION in ("aws", "azure", "local"):
        REGION = "ap-south-1"
    if not INSTANCE_ID:
        try:
            _, db_url, _, _ = get_active_writer_destination()
            if db_url and psycopg2:
                with psycopg2.connect(db_url) as conn:
                    with conn.cursor() as cur:
                        cur.execute("SELECT cloud_instance_id FROM instances WHERE id = 1 LIMIT 1;")
                        row = cur.fetchone()
                        if row and row[0]:
                            INSTANCE_ID = row[0]
        except Exception:
            pass
    if not INSTANCE_ID:
        INSTANCE_ID = "i-007480acd227f8f44"


def get_active_writer_destination():
    """
    Dynamically resolves the active database destination URL ('aws' or 'azure')
    using the cluster coordinator, guaranteeing telemetry writes follow failover.
    """
    try:
        from app.services.cluster_coordinator import coordinator
        active_db = coordinator.get_active_writer()
    except Exception:
        active_db = os.getenv("ACTIVE_DATABASE", "aws").strip().lower()

    env_name = "AZURE_DATABASE_URL" if active_db == "azure" else "DATABASE_URL"
    raw_url = os.getenv(env_name) or os.getenv("DATABASE_URL") or os.getenv("AZURE_DATABASE_URL")
    db_url = _normalise_db_url(raw_url)
    parsed = urlparse(db_url) if db_url else None
    host = parsed.hostname if parsed else None
    port = (parsed.port or 5432) if parsed else 5432
    return active_db, db_url, host, port


def check_config():
    resolve_instance_id_and_region()
    active_db, db_url, _, _ = get_active_writer_destination()
    if not INSTANCE_ID:
        raise RuntimeError("Missing environment variable: INSTANCE_ID")
    if not db_url:
        raise RuntimeError("Missing database URL: neither DATABASE_URL nor AZURE_DATABASE_URL is set.")


def bytes_to_mbps(total_bytes, period_seconds):

    if total_bytes is None:
        return None

    total_bits = total_bytes * 8
    bits_per_second = total_bits / period_seconds
    mbps = bits_per_second / 1_000_000
    return round(mbps, 6)


def get_ec2_metric(
    cloudwatch,
    metric_name,
    statistic,
    instance_id,
    hours=HOURS_TO_FETCH
):

    end_time = datetime.now(timezone.utc)
    start_time = end_time - timedelta(hours=hours)
    response = cloudwatch.get_metric_statistics(
        Namespace="AWS/EC2",
        MetricName=metric_name,
        Dimensions=[
            {
                "Name": "InstanceId",
                "Value": instance_id
            }
        ],
        StartTime=start_time,
        EndTime=end_time,
        Period=PERIOD_SECONDS,
        Statistics=[statistic]
    )

    data = {}

    for point in response["Datapoints"]:
        data[point["Timestamp"]] = point[statistic]
    return data


def find_cwagent_metric_dimensions(
    cloudwatch,
    metric_name,
    required_path=None
):

    print(f"\nSearching CWAgent metric: {metric_name}")
    paginator = cloudwatch.get_paginator("list_metrics")
    matching_metrics = []
    for page in paginator.paginate(
        Namespace="CWAgent",
        MetricName=metric_name
    ):

        for metric in page["Metrics"]:
            dimensions = metric["Dimensions"]
            dimension_dict = {
                dimension["Name"]: dimension["Value"]
                for dimension in dimensions
            }

            if required_path is not None:
                if dimension_dict.get("path") != required_path:
                    continue

            matching_metrics.append(
                {
                    "dimensions": dimensions,
                    "dimension_dict": dimension_dict
                }
            )

    if not matching_metrics:
        print(f"No CWAgent metrics found for {metric_name}")
        return None

    print(f"Found {len(matching_metrics)} matching metric(s)")

    for index, metric in enumerate(matching_metrics, start=1):
        print(f"\nMetric {index}:")
        print(metric["dimensions"])

    selected_dimensions = matching_metrics[0]["dimensions"]
    print("\nSelected dimensions:")
    print(selected_dimensions)
    return selected_dimensions


def get_cwagent_metric(
    cloudwatch,
    metric_name,
    dimensions,
    hours=HOURS_TO_FETCH
):

    if dimensions is None:
        print(f"Cannot fetch {metric_name}: dimensions not found.")
        return {}

    end_time = datetime.now(timezone.utc)
    start_time = end_time - timedelta(hours=hours)
    response = cloudwatch.get_metric_statistics(
        Namespace="CWAgent",
        MetricName=metric_name,
        Dimensions=dimensions,
        StartTime=start_time,
        EndTime=end_time,
        Period=PERIOD_SECONDS,
        Statistics=["Average"]
    )

    data = {}

    for point in response["Datapoints"]:
        data[point["Timestamp"]] = point["Average"]
    return data


def get_closest_value(
    metric_data,
    target_timestamp,
    max_difference_seconds=300
):

    if not metric_data:
        return None

    closest_timestamp = min(
        metric_data.keys(),
        key=lambda timestamp:
            abs((timestamp - target_timestamp).total_seconds())
    )

    difference = abs(
        (closest_timestamp - target_timestamp).total_seconds()
    )

    if difference <= max_difference_seconds:
        return metric_data[closest_timestamp]
    return None


def measure_latency_ms(host, port, timeout=3.0):
    """
    Measures TCP connection latency to the target host:port in milliseconds.
    If the connection times out, is refused, or fails with an OS error,
    it records the timeout ceiling (e.g., 3000.0 ms for a 3.0s timeout)
    rather than None. This ensures high-stress network outages are explicitly
    scored as severe anomalies instead of being imputed as nominal 0.0 ms.
    """
    start = time.perf_counter()
    try:
        with socket.create_connection((host, port), timeout=timeout):
            pass

        latency_ms = (time.perf_counter() - start) * 1000
        return round(latency_ms, 2)

    except (socket.timeout, ConnectionRefusedError, OSError) as error:
        timeout_ceiling_ms = round(timeout * 1000.0, 2)
        print(f"Latency probe failed ({error}); recording timeout ceiling: {timeout_ceiling_ms} ms")
        return timeout_ceiling_ms


def measure_packet_loss_percent(host, port, attempts=5, timeout=2.0):
    """
    No AWS metric exists for packet loss on a plain EC2 instance, and
    ICMP ping is typically blocked by the security group anyway. As a
    practical proxy, we attempt several TCP connections and measure
    what fraction fail: a reasonable stand-in for network reliability.
    """
    failures = 0
    for _ in range(attempts):
        try:
            with socket.create_connection((host, port), timeout=timeout):
                pass
        except (socket.timeout, ConnectionRefusedError, OSError):
            failures += 1
    return round((failures / attempts) * 100, 2)


def get_or_create_instance_row(
    cur,
    cloud_instance_id,
    region_code,
    provider="aws"
):

    cur.execute(
        """
        INSERT INTO cloud_regions
        (
            provider,
            region_code,
            display_name,
            is_primary
        )
        VALUES (%s, %s, %s, %s)
        ON CONFLICT (provider, region_code)
        DO NOTHING;
        """,
        (
            provider,
            region_code,
            REGION_DISPLAY_NAME,
            INSTANCE_ROLE == "primary"
        )
    )

    cur.execute(
        """
        SELECT id
        FROM cloud_regions
        WHERE provider = %s
        AND region_code = %s;
        """,
        (provider, region_code)
    )
    region_id = cur.fetchone()[0]

    cur.execute(
        """
        INSERT INTO instances
        (
            region_id,
            cloud_instance_id,
            instance_type,
            role,
            status
        )
        VALUES (%s, %s, %s, %s, 'running')
        ON CONFLICT (region_id, cloud_instance_id)
        DO NOTHING;
        """,
        (
            region_id,
            cloud_instance_id,
            INSTANCE_TYPE,
            INSTANCE_ROLE
        )
    )

    cur.execute(
        """
        SELECT id
        FROM instances
        WHERE region_id = %s
        AND cloud_instance_id = %s;
        """,
        (region_id, cloud_instance_id)
    )

    return cur.fetchone()[0]


# Inserts a metrics row only if this instance has no row for that
# timestamp yet. Each run re-reads the last hour from CloudWatch, so
# without this guard every run would duplicate the overlapping points.
INSERT_METRIC_IF_NEW_SQL = """
INSERT INTO metrics
(
    instance_id, "timestamp", cpu_utilization, memory_utilization,
    disk_utilization, network_in_mbps, network_out_mbps,
    latency_ms, packet_loss_percent
)
SELECT %s, %s, %s, %s, %s, %s, %s, %s, %s
WHERE NOT EXISTS (
    SELECT 1 FROM metrics
    WHERE instance_id = %s AND "timestamp" = %s
);
"""


def insert_metric_if_new(cur, instance_row_id, ts, cpu, memory, disk,
                         net_in, net_out, latency, packet_loss):
    cur.execute(
        INSERT_METRIC_IF_NEW_SQL,
        (
            instance_row_id, ts, cpu, memory, disk,
            net_in, net_out, latency, packet_loss,
            instance_row_id, ts
        )
    )
    return cur.rowcount


def collect_and_store_metrics():
    """
    Executes a single collection cycle, querying CloudWatch metrics and storing them
    into the currently authoritative database (AWS or Azure).
    """
    check_config()
    active_db, db_url, host, port = get_active_writer_destination()

    if active_db == "azure":
        print("\n" + "=" * 65)
        print("INSTANCE MIGRATED TO AZURE — AWS COLLECTOR DORMANT")
        print("Telemetry is produced directly on Azure. Skipping AWS CloudWatch collection cycle.")
        print("=" * 65)
        return {"status": "skipped", "reason": "migrated_to_azure", "active_database": active_db}

    print("\n" + "=" * 65)
    print("MULTI-CLOUD AWS METRICS COLLECTION")
    print(f"Region: {REGION} | Instance: {INSTANCE_ID}")
    print(f"Authoritative Database Destination: {active_db.upper()} ({host})")
    print("=" * 65)

    cloudwatch = boto3.client(
        "cloudwatch",
        region_name=REGION
    )

    print("\nFetching CPU Utilization...")
    cpu_data = get_ec2_metric(
        cloudwatch, "CPUUtilization", "Average", INSTANCE_ID
    )

    print("Fetching Network In...")
    net_in_data = get_ec2_metric(
        cloudwatch, "NetworkIn", "Sum", INSTANCE_ID
    )

    print("Fetching Network Out...")
    net_out_data = get_ec2_metric(
        cloudwatch, "NetworkOut", "Sum", INSTANCE_ID
    )

    print("\nFetching Memory Utilization...")
    memory_dimensions = find_cwagent_metric_dimensions(
        cloudwatch, "mem_used_percent"
    )
    mem_data = get_cwagent_metric(
        cloudwatch, "mem_used_percent", memory_dimensions
    )

    print("\nFetching Disk Utilization...")
    disk_dimensions = find_cwagent_metric_dimensions(
        cloudwatch, "disk_used_percent", required_path="/"
    )
    disk_data = get_cwagent_metric(
        cloudwatch, "disk_used_percent", disk_dimensions
    )

    print("\n" + "=" * 65)
    print("METRIC RESULTS")
    print("=" * 65)
    print(f"CPU points: {len(cpu_data)}")
    print(f"Network In points: {len(net_in_data)}")
    print(f"Network Out points: {len(net_out_data)}")
    print(f"Memory points: {len(mem_data)}")
    print(f"Disk points: {len(disk_data)}")

    timestamps = sorted(cpu_data.keys())
    if not timestamps:
        print("\nNo CPU metrics found.")
        return {"status": "empty", "active_database": active_db, "inserted": 0, "skipped": 0}

    latency_host = os.getenv("LATENCY_CHECK_HOST", host)
    latency_port = int(os.getenv("LATENCY_CHECK_PORT", str(port)))

    print("\n" + "=" * 65)
    print(f"Measuring latency to {latency_host}:{latency_port}")

    current_latency_ms = measure_latency_ms(latency_host, latency_port)
    print(
        f"Latency: {current_latency_ms} ms"
        if current_latency_ms is not None
        else "Latency unavailable"
    )

    current_packet_loss = measure_packet_loss_percent(latency_host, latency_port)
    print(f"Packet loss: {current_packet_loss}%")

    print(f"\nConnecting to PostgreSQL destination ({active_db.upper()})...")
    conn = psycopg2.connect(db_url, connect_timeout=15)

    try:
        cur = conn.cursor()

        instance_row_id = get_or_create_instance_row(
            cur, INSTANCE_ID, REGION
        )
        print(f"Database Instance ID: {instance_row_id}")

        latest_timestamp = timestamps[-1]
        inserted = 0
        skipped = 0

        print("\n" + "=" * 65)
        print(f"INSERTING METRICS INTO {active_db.upper()}")
        print("=" * 65)

        for ts in timestamps:
            cpu = cpu_data.get(ts)
            network_in_mbps = bytes_to_mbps(
                get_closest_value(net_in_data, ts), PERIOD_SECONDS
            )
            network_out_mbps = bytes_to_mbps(
                get_closest_value(net_out_data, ts), PERIOD_SECONDS
            )
            memory = get_closest_value(mem_data, ts)
            disk = get_closest_value(disk_data, ts)

            latency = current_latency_ms if ts == latest_timestamp else None
            packet_loss = (
                current_packet_loss if ts == latest_timestamp else None
            )

            added = insert_metric_if_new(
                cur, instance_row_id, ts, cpu, memory, disk,
                network_in_mbps, network_out_mbps, latency, packet_loss
            )
            if added:
                inserted += 1
                print(f"+ {ts}  cpu={cpu}  mem={memory}  disk={disk}")
                try:
                    cur.execute("SAVEPOINT metric_score_sp;")
                    from app.services.scoring import score_instance_psycopg2
                    score_instance_psycopg2(
                        cur,
                        instance_row_id,
                        ts,
                        {
                            "cpu_utilization": cpu,
                            "memory_utilization": memory,
                            "disk_utilization": disk,
                            "latency_ms": latency,
                            "packet_loss_percent": packet_loss
                        }
                    )
                    cur.execute("RELEASE SAVEPOINT metric_score_sp;")
                except Exception as score_err:
                    cur.execute("ROLLBACK TO SAVEPOINT metric_score_sp;")
                    print(f"  [Scoring Notice for {ts}] {score_err}")
            else:
                skipped += 1

        print(f"\nNew rows: {inserted} | Already present: {skipped}")

        # Ensure table for latest organic metrics snapshot exists
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS latest_organic_metrics (
                instance_id INTEGER PRIMARY KEY,
                "timestamp" TIMESTAMPTZ NOT NULL,
                cpu_utilization NUMERIC(5,2),
                memory_utilization NUMERIC(5,2),
                disk_utilization NUMERIC(5,2),
                network_in_mbps NUMERIC(10,2),
                network_out_mbps NUMERIC(10,2),
                latency_ms NUMERIC(8,2),
                packet_loss_percent NUMERIC(5,2),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            """
        )

        now_utc = datetime.now(timezone.utc)
        latest_cpu = cpu_data.get(latest_timestamp)
        latest_mem = get_closest_value(mem_data, latest_timestamp)
        latest_disk = get_closest_value(disk_data, latest_timestamp)
        latest_net_in = bytes_to_mbps(
            get_closest_value(net_in_data, latest_timestamp), PERIOD_SECONDS
        )
        latest_net_out = bytes_to_mbps(
            get_closest_value(net_out_data, latest_timestamp), PERIOD_SECONDS
        )

        # Current real-time point
        insert_metric_if_new(
            cur, instance_row_id, now_utc, latest_cpu, latest_mem,
            latest_disk, latest_net_in, latest_net_out,
            current_latency_ms, current_packet_loss
        )

        cur.execute(
            """
            INSERT INTO latest_organic_metrics (
                instance_id, "timestamp", cpu_utilization, memory_utilization,
                disk_utilization, network_in_mbps, network_out_mbps,
                latency_ms, packet_loss_percent, updated_at
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, now())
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
            """,
            (
                instance_row_id, now_utc, latest_cpu, latest_mem,
                latest_disk, latest_net_in, latest_net_out,
                current_latency_ms, current_packet_loss
            )
        )

        # Organic failure prediction
        try:
            cur.execute("SAVEPOINT organic_score_sp;")
            from app.services.scoring import score_instance_psycopg2
            pred_res = score_instance_psycopg2(
                cur,
                instance_row_id,
                now_utc,
                {
                    "cpu_utilization": latest_cpu,
                    "memory_utilization": latest_mem,
                    "disk_utilization": latest_disk,
                    "latency_ms": current_latency_ms,
                    "packet_loss_percent": current_packet_loss,
                }
            )
            cur.execute("RELEASE SAVEPOINT organic_score_sp;")
            print(
                f"[ML Prediction] Failure Probability: "
                f"{pred_res['failure_probability']}% "
                f"({pred_res['risk_level']}) recorded in {active_db.upper()}."
            )
        except Exception as ml_err:
            cur.execute("ROLLBACK TO SAVEPOINT organic_score_sp;")
            print(f"[ML Prediction Notice] {ml_err}")

        conn.commit()
        cur.close()

    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    print("\n" + "=" * 65)
    print(
        f"SUCCESS! Inserted {inserted} new metric rows into {active_db.upper()} "
        f"and updated organic baseline snapshot in PostgreSQL."
    )
    print("=" * 65)

    return {
        "status": "success",
        "active_database": active_db,
        "inserted": inserted,
        "skipped": skipped,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }


def main():
    import argparse
    parser = argparse.ArgumentParser(description="Multi-Cloud Failover-Aware AWS Metrics Collector")
    parser.add_argument("--loop", "--daemon", action="store_true", help="Run continuously in a loop")
    parser.add_argument("--interval", type=int, default=300, help="Loop interval in seconds (default: 300)")
    args = parser.parse_args()

    if not args.loop:
        collect_and_store_metrics()
        return

    print(f"Starting continuous telemetry collection loop (interval: {args.interval}s)...")
    while True:
        try:
            collect_and_store_metrics()
        except KeyboardInterrupt:
            print("\nCollector loop terminated by user.")
            break
        except Exception as e:
            print(f"[COLLECTOR ERROR] Telemetry collection cycle encountered error: {e}")
            print("Re-evaluating active database destination on next iteration...")
        time.sleep(args.interval)


if __name__ == "__main__":
    main()