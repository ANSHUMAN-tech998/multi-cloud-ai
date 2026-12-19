import os
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

_backend_env = Path(__file__).resolve().parents[1] / ".env"
if _backend_env.exists():
    load_dotenv(_backend_env)
load_dotenv()

AZURE_DATABASE_URL = os.getenv("AZURE_DATABASE_URL")

azure_engine = create_engine(
    AZURE_DATABASE_URL,
    pool_pre_ping=True,
    pool_recycle=300,
    connect_args={"connect_timeout": 15}
) if AZURE_DATABASE_URL else None

AzureSessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=azure_engine
) if azure_engine else None
