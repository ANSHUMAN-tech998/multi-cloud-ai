"""
One-time setup script:
 1. Loads database_schema.sql (creates all 9 project tables)
 2. Creates a limited-privilege user (arin_backend) for backend dev access

Run this once from your own machine, connected as the RDS master user.
Requires: pip install psycopg2-binary
"""

import psycopg2

# ---- Master credentials (yours â€” set during RDS creation) ----
MASTER_HOST = "multicloud-db.cvs2smawsfl5.ap-south-1.rds.amazonaws.com"
MASTER_USER = "postgres"
MASTER_PASSWORD = os.environ["DB_PASSWORD"]   # <-- replace with your real master password
DB_NAME = "postgres"                            # <-- default DB created by RDS (not "multicloud")

# ---- Password to set for Arin's new limited user ----
ARIN_PASSWORD = __import__("os").environ.get("ARIN_PASSWORD", "")  # <-- replace before running

conn = psycopg2.connect(
    host=MASTER_HOST, port=5432, dbname=DB_NAME,
    user=MASTER_USER, password=MASTER_PASSWORD
)
conn.autocommit = True
cur = conn.cursor()

# 1. Load the schema (creates all 9 tables) â€” only run this once.
#    If you've already loaded it before, comment out this block â€”
#    re-running CREATE TABLE on existing tables will error.
with open("database_schema.sql", "r") as f:
    cur.execute(f.read())
print("Schema loaded â€” 9 tables created.")

# 2. Create Arin's limited user (safe to re-run if it fails partway â€”
#    but if the user already exists, this line alone will error; see note below)
cur.execute(f"CREATE USER arin_backend WITH PASSWORD '{ARIN_PASSWORD}';")
cur.execute(f"GRANT ALL PRIVILEGES ON DATABASE {DB_NAME} TO arin_backend;")
cur.execute("GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO arin_backend;")
print("arin_backend user created and granted access.")

cur.close()
conn.close()
print("Done.")

# ---------------------------------------------------------------------
# If you need to re-run just the user-creation part later (e.g. schema
# already loaded), comment out the "Load the schema" block above first,
# otherwise it will fail trying to recreate existing tables.
# ---------------------------------------------------------------------

