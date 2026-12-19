import psycopg
from getpass import getpass

DATABASES = [
    {
        "name": "AWS RDS",
        "host": "multicloud-db.cvs2smawsfl5.ap-south-1.rds.amazonaws.com",
        "user": "postgres",
        "dbname": "postgres",
    },
    {
        "name": "Azure PostgreSQL",
        "host": "multicloud-pg-anshu01.postgres.database.azure.com",
        "user": "pgadmin",
        "dbname": "postgres",
    },
]

for db in DATABASES:
    print(f"\nConnecting to {db['name']}...")
    password = getpass(f"Enter {db['name']} password: ")

    try:
        with psycopg.connect(
            host=db["host"],
            port=5432,
            dbname=db["dbname"],
            user=db["user"],
            password=password,
            sslmode="require",
            connect_timeout=15,
        ) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT current_database(), current_user, version();"
                )
                result = cur.fetchone()

                print("CONNECTION SUCCESSFUL!")
                print("Database:", result[0])
                print("User:", result[1])
                print("Version:", result[2].split(",")[0])

    except Exception as e:
        print("CONNECTION FAILED:", str(e))

    finally:
        password = None
