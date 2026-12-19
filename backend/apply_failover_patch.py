from pathlib import Path

# 1. Replace database.py
database_code = '''import os
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

load_dotenv()

ACTIVE_DATABASE = os.getenv("ACTIVE_DATABASE", "aws").strip().lower()

if ACTIVE_DATABASE not in ("aws", "azure"):
    raise RuntimeError("ACTIVE_DATABASE must be either 'aws' or 'azure'.")

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./local.db")
AZURE_DATABASE_URL = os.getenv("AZURE_DATABASE_URL")


def _create_database_engine(url):
    if not url:
        raise RuntimeError("Database URL is missing for the selected database.")

    if url.startswith("postgresql://"):
        url = url.replace(
            "postgresql://",
            "postgresql+psycopg2://",
            1
        )

    if "sqlite" in url:
        return create_engine(
            url,
            connect_args={"check_same_thread": False}
        )

    return create_engine(
        url,
        pool_size=10,
        max_overflow=20,
        pool_recycle=300,
        pool_pre_ping=True,
        connect_args={"connect_timeout": 5}
    )


aws_engine = _create_database_engine(DATABASE_URL)
azure_engine = (
    _create_database_engine(AZURE_DATABASE_URL)
    if AZURE_DATABASE_URL else None
)


def get_active_engine():
    if ACTIVE_DATABASE == "azure":
        if azure_engine is None:
            raise RuntimeError(
                "ACTIVE_DATABASE is azure, but AZURE_DATABASE_URL is missing."
            )
        return azure_engine

    return aws_engine


# Keep existing imports compatible.
engine = get_active_engine()
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

Base = declarative_base()


def get_db():
    active_session = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=get_active_engine()
    )
    db = active_session()
    try:
        yield db
    finally:
        db.close()
'''

Path("app/database.py").write_text(database_code, encoding="utf-8")


# 2. Update main.py without replacing its routes.
main_path = Path("app/main.py")
main_code = main_path.read_text(encoding="utf-8")

old_import = "from app.database import engine, Base"
new_import = "from app.database import get_active_engine, ACTIVE_DATABASE, Base"

if old_import not in main_code:
    raise RuntimeError("Expected database import not found in main.py")

main_code = main_code.replace(old_import, new_import, 1)

old_create = "Base.metadata.create_all(bind=engine)"
new_create = "Base.metadata.create_all(bind=get_active_engine())"

if old_create not in main_code:
    raise RuntimeError("Expected create_all call not found in main.py")

main_code = main_code.replace(old_create, new_create, 1)

old_health = '''        with engine.connect() as conn:
            conn.execution_options(timeout=2).execute(text("SELECT 1;"))
        return {
            "status": "healthy",
            "db": "ok"
        }'''

new_health = '''        active_engine = get_active_engine()
        with active_engine.connect() as conn:
            conn.execute(text("SELECT 1;"))
        return {
            "status": "healthy",
            "db": "ok",
            "active_database": ACTIVE_DATABASE
        }'''

if old_health not in main_code:
    raise RuntimeError("Expected health check code not found in main.py")

main_code = main_code.replace(old_health, new_health, 1)
main_path.write_text(main_code, encoding="utf-8")


# 3. Update collector database selection.
collector_path = Path("app/cloud/aws_metrics.py")
collector = collector_path.read_text(encoding="utf-8")

old_import = "import os"
new_import = "import os\nfrom dotenv import load_dotenv\n\nload_dotenv()"

if old_import not in collector:
    raise RuntimeError("Expected os import not found in collector")

collector = collector.replace(old_import, new_import, 1)

old_url = 'DATABASE_URL = _normalise_db_url(os.getenv("DATABASE_URL"))'
new_url = '''ACTIVE_DATABASE = os.getenv("ACTIVE_DATABASE", "aws").strip().lower()
DATABASE_ENV_NAME = (
    "AZURE_DATABASE_URL" if ACTIVE_DATABASE == "azure"
    else "DATABASE_URL"
)
DATABASE_URL = _normalise_db_url(os.getenv(DATABASE_ENV_NAME))'''

if old_url not in collector:
    raise RuntimeError("Expected collector DATABASE_URL assignment not found")

collector = collector.replace(old_url, new_url, 1)

old_check = '''    missing = [
        name
        for name in ("INSTANCE_ID", "DATABASE_URL")
        if not os.getenv(name)
    ]'''

new_check = '''    if ACTIVE_DATABASE not in ("aws", "azure"):
        raise RuntimeError("ACTIVE_DATABASE must be either 'aws' or 'azure'.")

    missing = [
        name
        for name in ("INSTANCE_ID", DATABASE_ENV_NAME)
        if not os.getenv(name)
    ]'''

if old_check not in collector:
    raise RuntimeError("Expected collector configuration check not found")

collector = collector.replace(old_check, new_check, 1)

old_print = '    print(f"Region: {REGION} | Instance: {INSTANCE_ID}")'
new_print = '''    print(f"Region: {REGION} | Instance: {INSTANCE_ID}")
    print(f"Database destination: {ACTIVE_DATABASE.upper()}")'''

if old_print not in collector:
    raise RuntimeError("Expected collector startup message not found")

collector = collector.replace(old_print, new_print, 1)

collector_path.write_text(collector, encoding="utf-8")

print("PATCH COMPLETED: database.py, main.py, aws_metrics.py")
