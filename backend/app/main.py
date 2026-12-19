import os
import logging

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)

from fastapi import FastAPI, Response, Request, status
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.routes import metrics, predictions, alerts, migrations, transactions, config, database
from app.database import (
    get_active_engine,
    get_active_database,
    get_configured_engine,
    ACTIVE_DATABASE,
    Base,
)
from app.services.failover_manager import failover_manager
from app.services.cluster_coordinator import coordinator

# Auto-create newly registered tables if they do not exist
try:
    active_eng = get_active_engine()
    Base.metadata.create_all(bind=active_eng)
    coordinator.ensure_schema(active_eng)
except Exception as _e:
    pass

app = FastAPI(title="Multi-Cloud AI Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def write_fencing_middleware(request: Request, call_next):
    # Enforce write fencing on mutating HTTP methods
    if request.method in ("POST", "PUT", "DELETE", "PATCH"):
        path = request.url.path
        # Minimal set of exempt control plane / disaster recovery routes:
        # 1. /api/database/failover: Disaster recovery switch to Azure
        # 2. /api/database/failback: Disaster recovery switch back to AWS
        # 3. /api/database/restore-baseline: Idempotent baseline restoration
        # 4. /api/predictions/inject-spike: Demo spike injector (protected by DEMO_TOKEN)
        # All other application writes (/transactions, /metrics, etc.) are strictly fenced.
        EXEMPT_PATHS = (
            "/api/database/failover",
            "/api/database/failback",
            "/api/database/restore-baseline",
            "/api/predictions/inject-spike",
        )
        if not any(path.startswith(prefix) for prefix in EXEMPT_PATHS):
            coord_state = coordinator.get_cluster_state()
            active_writer = coord_state.get("active_writer", "aws")
            node_role = os.getenv("NODE_ROLE", "primary").strip().lower()

            # Rule: If cluster coordinator cannot be read, last known state is used for up to 60s.
            # Beyond 60s, coordinator state is stale -> reject writes with 503 Service Unavailable.
            # Known limitation: Distributed network partition or failure to reach coordination tables
            # forces a fail-closed write fence after 60s to prevent split-brain dual writes.
            if coord_state.get("is_stale"):
                state_age = coord_state.get("state_age_seconds", 999)
                return JSONResponse(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    content={
                        "detail": f"Write rejected: Cluster coordination state is stale (> 60s limit, age: {state_age}s). Unreachable coordinator prevents verifying active writer.",
                        "configured_database": ACTIVE_DATABASE,
                        "active_database": active_writer,
                        "cluster_state": coord_state.get("cluster_state", "UNKNOWN"),
                        "fence_token": coord_state.get("fence_token", 1),
                        "limitation": "Known limitation: writes are rejected when cluster coordinator is unreachable for >60s to prevent split-brain.",
                    },
                )

            # Rule: Writes are permitted if and only if ACTIVE_DATABASE == active_writer from coordinator
            if ACTIVE_DATABASE != active_writer:
                return JSONResponse(
                    status_code=status.HTTP_403_FORBIDDEN,
                    content={
                        "detail": f"Write rejected: host configured for '{ACTIVE_DATABASE}' cannot accept writes while '{active_writer.upper()}' is the active writer.",
                        "configured_database": ACTIVE_DATABASE,
                        "active_database": active_writer,
                        "cluster_state": coord_state.get("cluster_state", "NORMAL"),
                        "fence_token": coord_state.get("fence_token", 1),
                        "node_role": node_role,
                    },
                )
    return await call_next(request)

@app.on_event("startup")
async def startup_event():
    # Start health monitoring and 5-minute sync scheduler
    failover_manager.start_background_tasks()

@app.on_event("shutdown")
async def shutdown_event():
    failover_manager.stop_background_tasks()

app.include_router(
    database.router,
    prefix="/api/database",
    tags=["database"]
)

app.include_router(
    config.router,
    prefix="/api/config",
    tags=["config"]
)

app.include_router(
    metrics.router,
    prefix="/api/metrics",
    tags=["metrics"]
)

app.include_router(
    predictions.router,
    prefix="/api/predictions",
    tags=["predictions"]
)

app.include_router(
    alerts.router,
    prefix="/api/alerts",
    tags=["alerts"]
)

app.include_router(
    migrations.router,
    prefix="/api/migrations",
    tags=["migrations"]
)

app.include_router(
    transactions.router,
    prefix="/api/transactions",
    tags=["transactions"]
)

app.include_router(
    transactions.recovery_router,
    prefix="/api/recovery",
    tags=["recovery"]
)


@app.get("/")
def root():
    coord_state = coordinator.get_cluster_state()
    return {
        "status": "running",
        "region": os.getenv("REGION", "unknown"),
        "node_role": os.getenv("NODE_ROLE", "primary"),
        "configured_database": ACTIVE_DATABASE,
        "active_database": coord_state.get("active_writer", "aws"),
        "cluster_state": coord_state.get("cluster_state", "NORMAL"),
        "fence_token": coord_state.get("fence_token", 1),
    }


@app.get("/health")
def health(response: Response):
    """
    Health check returning 200 only if SELECT 1 succeeds on this node's
    configured database. Includes active database (authoritative active writer),
    cluster state, and fence token.
    """
    coord_state = coordinator.get_cluster_state()
    active_db = coord_state.get("active_writer", "aws")
    fence_token = coord_state.get("fence_token", 1)
    cluster_state = coord_state.get("cluster_state", "NORMAL")

    try:
        configured_engine = get_configured_engine()
        with configured_engine.connect() as conn:
            conn.execution_options(timeout=3).execute(text("SELECT 1;"))

        return {
            "status": "healthy",
            "db": "ok",
            "configured_database": ACTIVE_DATABASE,
            "active_database": active_db,
            "cluster_state": cluster_state,
            "fence_token": fence_token,
            "aws_healthy": failover_manager.last_aws_healthy,
            "azure_healthy": failover_manager.last_azure_healthy,
        }
    except Exception as e:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return {
            "status": "unhealthy",
            "db": "unreachable",
            "configured_database": ACTIVE_DATABASE,
            "active_database": active_db,
            "cluster_state": cluster_state,
            "fence_token": fence_token,
            "aws_healthy": failover_manager.last_aws_healthy,
            "azure_healthy": failover_manager.last_azure_healthy,
            "error": str(e),
        }


@app.get("/api/health")
def api_health(response: Response):
    return health(response)