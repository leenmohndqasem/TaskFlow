import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config.settings import get_settings
from app.database.mongodb_repository import MongoDBRepository
from app.database.sqlserver_repository import SQLServerRepository
from app.routers import auth_router, project_router, task_router
from app.services.auth_service import AuthService
from app.services.project_service import ProjectService
from app.services.task_facade import TaskFacade

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger(__name__)

settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="Enterprise Task & Resource Management System (FastAPI + SQL Server + MongoDB)",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

sql_repo = SQLServerRepository(connection_string=settings.sqlserver_connection_string)
mongo_repo = MongoDBRepository(
    mongo_uri=settings.mongo_uri,
    db_name=settings.mongo_db_name,
)
auth_service = AuthService(sql_repo=sql_repo)
project_service = ProjectService(sql_repo=sql_repo)
task_facade = TaskFacade(
    sql_repo=sql_repo,
    mongo_repo=mongo_repo,
    auth_service=auth_service,
    project_service=project_service,
)


def provide_facade() -> TaskFacade:
    """Return the shared TaskFacade instance."""
    return task_facade


app.dependency_overrides[auth_router.get_task_facade] = provide_facade
app.dependency_overrides[project_router.get_task_facade] = provide_facade
app.dependency_overrides[task_router.get_task_facade] = provide_facade

app.include_router(auth_router.router, prefix=settings.api_v1_prefix)
app.include_router(project_router.router, prefix=settings.api_v1_prefix)
app.include_router(task_router.router, prefix=settings.api_v1_prefix)


@app.get("/health", tags=["Health"])
def health_check() -> dict[str, str]:
    """Simple health check endpoint."""
    return {"status": "ok", "service": settings.app_name}
