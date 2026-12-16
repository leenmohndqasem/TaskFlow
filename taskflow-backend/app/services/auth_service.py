import logging
from typing import Any

from app.database.sqlserver_repository import SQLServerRepository

logger = logging.getLogger(__name__)


class AuthService:
    """Service layer handling user registration and lookup logic."""

    def __init__(self, sql_repo: SQLServerRepository) -> None:
        """Inject the SQL Server repository."""
        self.sql_repo = sql_repo

    def register_user(
        self,
        username: str,
        email: str,
        full_name: str,
        role: str = "member",
        department_id: int | None = None,
    ) -> dict[str, Any]:
        """Create a user in SQL Server and return the created user record."""
        existing = self.sql_repo.get_user_by_username(username)
        if existing is not None:
            raise ValueError(f"Username '{username}' already exists.")

        user_id = self.sql_repo.create_user(
            username=username,
            email=email,
            full_name=full_name,
            role=role,
            department_id=department_id,
        )
        created = self.sql_repo.get_user_by_username(username)
        if created is not None:
            return created

        return {
            "id": user_id,
            "username": username,
            "email": email,
            "full_name": full_name,
            "role": role,
            "department_id": department_id,
        }

    def get_user_profile_data(self, username: str) -> dict[str, Any] | None:
        """Retrieve user details from SQL Server by username."""
        return self.sql_repo.get_user_by_username(username)
