import logging
from typing import Any

from app.database.mongodb_repository import MongoDBRepository
from app.database.sqlserver_repository import SQLServerRepository
from app.services.auth_service import AuthService
from app.services.project_service import ProjectService

logger = logging.getLogger(__name__)


class TaskFacade:
    """Facade coordinating SQL Server relational data and MongoDB audit logs/comments."""

    def __init__(
        self,
        sql_repo: SQLServerRepository,
        mongo_repo: MongoDBRepository,
        auth_service: AuthService,
        project_service: ProjectService,
    ) -> None:
        """Inject repositories and services via Dependency Injection."""
        self.sql_repo = sql_repo
        self.mongo_repo = mongo_repo
        self.auth_service = auth_service
        self.project_service = project_service

    def register_user_workflow(
        self,
        username: str,
        email: str,
        full_name: str,
        role: str = "member",
        department_id: int | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Register a user in SQL Server and log the registration event with device metadata in MongoDB."""
        user = self.auth_service.register_user(
            username=username,
            email=email,
            full_name=full_name,
            role=role,
            department_id=department_id,
        )
        log_id = self.mongo_repo.log_event(
            user_id=user["id"],
            username=user["username"],
            action="USER_REGISTERED",
            entity_type="user",
            entity_id=user["id"],
            metadata=metadata or {},
        )
        return {
            "user": user,
            "audit_log_id": log_id,
        }

    def get_aggregated_user_profile(self, username: str) -> dict[str, Any] | None:
        """Combine user data from SQL Server with audit logs and task summary from MongoDB/SQL."""
        user = self.auth_service.get_user_profile_data(username)
        if user is None:
            return None

        logs = self.mongo_repo.get_user_logs(username=username, limit=25)
        all_tasks = self.sql_repo.list_tasks()
        user_tasks = [t for t in all_tasks if t["assignee_id"] == user["id"]]

        stats = {
            "total": len(user_tasks),
            "pending": sum(1 for t in user_tasks if t["status"] == "Pending"),
            "in_progress": sum(1 for t in user_tasks if t["status"] == "In Progress"),
            "completed": sum(1 for t in user_tasks if t["status"] == "Completed"),
            "blocked": sum(1 for t in user_tasks if t["status"] == "Blocked"),
        }

        return {
            "user": user,
            "task_stats": stats,
            "tasks": user_tasks,
            "recent_logs": logs,
        }

    def create_task_workflow(
        self,
        title: str,
        project_id: int,
        assignee_id: int,
        description: str | None = None,
        priority: str = "Medium",
        actor_username: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Create a task in SQL Server with status 'Pending' and record an audit log in MongoDB."""
        self.project_service.ensure_project_ready(project_id=project_id, assignee_id=assignee_id)
        task_id = self.sql_repo.create_task(
            title=title,
            description=description,
            priority=priority,
            project_id=project_id,
            assignee_id=assignee_id,
        )
        task = self.sql_repo.get_task_by_id(task_id)

        self.mongo_repo.log_event(
            user_id=assignee_id,
            username=actor_username or f"user_{assignee_id}",
            action="TASK_CREATED",
            entity_type="task",
            entity_id=task_id,
            metadata={"project_id": project_id, "priority": priority, **(metadata or {})},
        )
        return task or {"id": task_id, "title": title, "status": "Pending"}

    def update_task_status_workflow(
        self,
        task_id: int,
        status: str,
        actor_username: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any] | None:
        """Update task status in SQL Server and record the status transition in MongoDB audit logs."""
        updated = self.sql_repo.update_task_status(task_id=task_id, status=status)
        if not updated:
            return None

        task = self.sql_repo.get_task_by_id(task_id)
        self.mongo_repo.log_event(
            user_id=task["assignee_id"] if task else None,
            username=actor_username or (f"user_{task['assignee_id']}" if task else "system"),
            action="TASK_STATUS_UPDATED",
            entity_type="task",
            entity_id=task_id,
            metadata={"new_status": status, **(metadata or {})},
        )
        return task

    def list_tasks_workflow(self) -> list[dict[str, Any]]:
        """List all tasks from SQL Server."""
        return self.sql_repo.list_tasks()

    def add_task_comment_workflow(
        self,
        task_id: int,
        user_id: int | None,
        username: str,
        comment_text: str,
        attachments: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        """Store a dynamic comment in MongoDB and record a log entry."""
        comment_id = self.mongo_repo.add_task_comment(
            task_id=task_id,
            user_id=user_id,
            username=username,
            comment_text=comment_text,
            attachments=attachments or [],
        )
        self.mongo_repo.log_event(
            user_id=user_id,
            username=username,
            action="TASK_COMMENT_ADDED",
            entity_type="task",
            entity_id=task_id,
            metadata={"comment_id": comment_id, "attachments_count": len(attachments or [])},
        )
        return {
            "id": comment_id,
            "task_id": task_id,
            "user_id": user_id,
            "username": username,
            "comment_text": comment_text,
            "attachments": attachments or [],
        }

    def get_task_comments_workflow(self, task_id: int) -> list[dict[str, Any]]:
        """Retrieve all dynamic comments for a task from MongoDB."""
        return self.mongo_repo.get_task_comments(task_id=task_id)
