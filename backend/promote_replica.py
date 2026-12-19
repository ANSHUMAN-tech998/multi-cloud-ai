
import boto3
import time

REPLICA_REGION = "ap-southeast-1"
REPLICA_IDENTIFIER = "multicloud-db-replica-sg"


def promote_replica():
    rds = boto3.client("rds", region_name=REPLICA_REGION)

    print(f"Promoting {REPLICA_IDENTIFIER} in {REPLICA_REGION}...")
    rds.promote_read_replica(DBInstanceIdentifier=REPLICA_IDENTIFIER)

    print("Promotion initiated. Waiting for it to complete (this can take several minutes)...")
    while True:
        response = rds.describe_db_instances(DBInstanceIdentifier=REPLICA_IDENTIFIER)
        instance = response["DBInstances"][0]
        status = instance["DBInstanceStatus"]
        print(f"  Status: {status}")

        if status == "available" and "ReadReplicaSourceDBInstanceIdentifier" not in instance:
            print("Promotion complete. This database is now an independent primary.")
            break

        time.sleep(15)

    return instance["Endpoint"]["Address"]


if __name__ == "__main__":
    new_endpoint = promote_replica()
    print(f"\nNew independent Singapore database endpoint: {new_endpoint}")
    print("Update DATABASE_URL wherever the Singapore application connects to point here.")