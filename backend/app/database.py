import os
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

_backend_env = Path(__file__).resolve().parents[1] / ".env"
if _backend_env.exists():
    load_dotenv(_backend_env)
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
        connect_args={"connect_timeout": 3}
    )


aws_engine = _create_database_engine(DATABASE_URL)
azure_engine = (
    _create_database_engine(AZURE_DATABASE_URL)
    if AZURE_DATABASE_URL else None
)


def get_active_database() -> str:
    """
    Returns the current active writer database name ('aws' or 'azure')
    from the authoritative cluster coordinator.
    """
    try:
        from app.services.cluster_coordinator import coordinator
        return coordinator.get_active_writer()
    except Exception:
        return os.getenv("ACTIVE_DATABASE", "aws").strip().lower()


def get_active_engine():
    """
    Dynamically returns the SQLAlchemy Engine for the active writer database.
    """
    active_db = get_active_database()
    if active_db == "azure":
        if azure_engine is None:
            raise RuntimeError(
                "Active database is azure, but AZURE_DATABASE_URL is missing."
            )
        return azure_engine

    return aws_engine


def get_configured_engine():
    """
    Returns the SQLAlchemy Engine for this node's statically configured database
    (defined by ACTIVE_DATABASE environment variable, default 'aws').
    """
    if ACTIVE_DATABASE == "azure":
        if azure_engine is None:
            raise RuntimeError(
                "Configured database is azure, but AZURE_DATABASE_URL is missing."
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
