import logging

from app.database.sqlserver_repository import SQLServerRepository

logger = logging.getLogger(__name__)


class ProjectService:
    """Service layer handling project-level checks and coordination."""

    def __init__(self, sql_repo: SQLServerRepository) -> None:
        """Inject the SQL Server repository."""
        self.sql_repo = sql_repo

    def ensure_project_ready(self, project_id: int, assignee_id: int) -> None:
        """Verify or ensure the target project exists before assigning tasks."""
        self.sql_repo.ensure_default_project(project_id=project_id, assignee_id=assignee_id)
