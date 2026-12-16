import logging
from typing import Any

import pyodbc

logger = logging.getLogger(__name__)


class SQLServerRepository:
    """Repository managing relational entities and ACID operations in SQL Server."""

    def __init__(self, connection_string: str) -> None:
        """Initialize the repository with a connection string and ensure tables exist."""
        self.connection_string = connection_string
        self._initialize_tables()

    def _get_connection(self) -> pyodbc.Connection:
        """Create and return a new pyodbc connection."""
        return pyodbc.connect(self.connection_string, timeout=10)

    def _initialize_tables(self) -> None:
        """Create core tables (users, departments, projects, tasks) if they do not exist."""
        ddl_statements = [
            """
            IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='departments' AND xtype='U')
            CREATE TABLE departments (
                id INT IDENTITY(1,1) PRIMARY KEY,
                name NVARCHAR(120) NOT NULL UNIQUE,
                description NVARCHAR(255) NULL
            );
            """,
            """
            IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='users' AND xtype='U')
            CREATE TABLE users (
                id INT IDENTITY(1,1) PRIMARY KEY,
                username NVARCHAR(100) NOT NULL UNIQUE,
                email NVARCHAR(150) NOT NULL UNIQUE,
                full_name NVARCHAR(150) NOT NULL,
                role NVARCHAR(50) NOT NULL DEFAULT 'member',
                department_id INT NULL,
                created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                CONSTRAINT FK_users_departments FOREIGN KEY (department_id)
                    REFERENCES departments(id)
            );
            """,
            """
            IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='projects' AND xtype='U')
            CREATE TABLE projects (
                id INT IDENTITY(1,1) PRIMARY KEY,
                name NVARCHAR(150) NOT NULL,
                description NVARCHAR(500) NULL,
                department_id INT NULL,
                owner_id INT NULL,
                created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                CONSTRAINT FK_projects_departments FOREIGN KEY (department_id)
                    REFERENCES departments(id),
                CONSTRAINT FK_projects_users FOREIGN KEY (owner_id)
                    REFERENCES users(id)
            );
            """,
            """
            IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='tasks' AND xtype='U')
            CREATE TABLE tasks (
                id INT IDENTITY(1,1) PRIMARY KEY,
                title NVARCHAR(200) NOT NULL,
                description NVARCHAR(1000) NULL,
                status NVARCHAR(50) NOT NULL DEFAULT 'Pending',
                priority NVARCHAR(50) NOT NULL DEFAULT 'Medium',
                project_id INT NOT NULL,
                assignee_id INT NOT NULL,
                created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                CONSTRAINT FK_tasks_projects FOREIGN KEY (project_id)
                    REFERENCES projects(id),
                CONSTRAINT FK_tasks_users FOREIGN KEY (assignee_id)
                    REFERENCES users(id)
            );
            """,
        ]

        try:
            with self._get_connection() as conn:
                cursor = conn.cursor()
                for sql in ddl_statements:
                    cursor.execute(sql)
                conn.commit()
                logger.info("SQL Server tables verified/initialized successfully.")
        except pyodbc.Error as exc:
            logger.exception("Failed to initialize SQL Server tables: %s", exc)
            raise

    def create_user(
        self,
        username: str,
        email: str,
        full_name: str,
        role: str = "member",
        department_id: int | None = None,
    ) -> int:
        """Insert a new user and return the generated ID via OUTPUT INSERTED.id."""
        query = """
            INSERT INTO users (username, email, full_name, role, department_id)
            OUTPUT INSERTED.id
            VALUES (?, ?, ?, ?, ?);
        """
        try:
            with self._get_connection() as conn:
                cursor = conn.cursor()
                cursor.execute(query, (username, email, full_name, role, department_id))
                row = cursor.fetchone()
                conn.commit()
                if row is None:
                    raise RuntimeError("Failed to retrieve inserted user ID.")
                user_id = int(row[0])
                logger.info("Created SQL Server user id=%s username=%s", user_id, username)
                return user_id
        except pyodbc.Error as exc:
            logger.exception("Database error in create_user: %s", exc)
            raise

    def get_user_by_username(self, username: str) -> dict[str, Any] | None:
        """Fetch a user record by username."""
        query = """
            SELECT id, username, email, full_name, role, department_id, created_at
            FROM users
            WHERE username = ?;
        """
        try:
            with self._get_connection() as conn:
                cursor = conn.cursor()
                cursor.execute(query, (username,))
                row = cursor.fetchone()
                if row is None:
                    return None
                return {
                    "id": int(row[0]),
                    "username": str(row[1]),
                    "email": str(row[2]),
                    "full_name": str(row[3]),
                    "role": str(row[4]),
                    "department_id": int(row[5]) if row[5] is not None else None,
                    "created_at": row[6].isoformat() if row[6] is not None else None,
                }
        except pyodbc.Error as exc:
            logger.exception("Database error in get_user_by_username: %s", exc)
            raise

    def ensure_default_project(self, project_id: int, assignee_id: int) -> None:
        """Ensure a project exists when creating a task if needed during initial testing."""
        check_query = "SELECT id FROM projects WHERE id = ?;"
        insert_query = """
            SET IDENTITY_INSERT projects ON;
            INSERT INTO projects (id, name, description, owner_id)
            VALUES (?, ?, ?, ?);
            SET IDENTITY_INSERT projects OFF;
        """
        try:
            with self._get_connection() as conn:
                cursor = conn.cursor()
                cursor.execute(check_query, (project_id,))
                if cursor.fetchone() is None:
                    cursor.execute(
                        insert_query,
                        (
                            project_id,
                            f"Default Project #{project_id}",
                            "Auto-created project for initial workflow",
                            assignee_id,
                        ),
                    )
                    conn.commit()
        except pyodbc.Error as exc:
            logger.exception("Database error in ensure_default_project: %s", exc)
            raise

    def create_task(
        self,
        title: str,
        project_id: int,
        assignee_id: int,
        description: str | None = None,
        priority: str = "Medium",
    ) -> int:
        """Create a new task associated with a project and user with status 'Pending'."""
        query = """
            INSERT INTO tasks (title, description, status, priority, project_id, assignee_id)
            OUTPUT INSERTED.id
            VALUES (?, ?, 'Pending', ?, ?, ?);
        """
        try:
            with self._get_connection() as conn:
                cursor = conn.cursor()
                cursor.execute(query, (title, description, priority, project_id, assignee_id))
                row = cursor.fetchone()
                conn.commit()
                if row is None:
                    raise RuntimeError("Failed to retrieve inserted task ID.")
                task_id = int(row[0])
                logger.info("Created SQL Server task id=%s title=%s", task_id, title)
                return task_id
        except pyodbc.Error as exc:
            logger.exception("Database error in create_task: %s", exc)
            raise

    def update_task_status(self, task_id: int, status: str) -> bool:
        """Update the status of an existing task and return True if updated."""
        query = """
            UPDATE tasks
            SET status = ?, updated_at = SYSUTCDATETIME()
            WHERE id = ?;
        """
        try:
            with self._get_connection() as conn:
                cursor = conn.cursor()
                cursor.execute(query, (status, task_id))
                updated_rows = cursor.rowcount
                conn.commit()
                success = updated_rows > 0
                logger.info("Updated task id=%s status=%s success=%s", task_id, status, success)
                return success
        except pyodbc.Error as exc:
            logger.exception("Database error in update_task_status: %s", exc)
            raise

    def get_task_by_id(self, task_id: int) -> dict[str, Any] | None:
        """Fetch a single task by ID."""
        query = """
            SELECT id, title, description, status, priority, project_id, assignee_id, created_at, updated_at
            FROM tasks
            WHERE id = ?;
        """
        try:
            with self._get_connection() as conn:
                cursor = conn.cursor()
                cursor.execute(query, (task_id,))
                row = cursor.fetchone()
                if row is None:
                    return None
                return {
                    "id": int(row[0]),
                    "title": str(row[1]),
                    "description": str(row[2]),
                    "status": str(row[3]),
                    "priority": str(row[4]),
                    "project_id": int(row[5]),
                    "assignee_id": int(row[6]),
                    "created_at": row[7].isoformat() if row[7] is not None else None,
                    "updated_at": row[8].isoformat() if row[8] is not None else None,
                }
        except pyodbc.Error as exc:
            logger.exception("Database error in get_task_by_id: %s", exc)
            raise

    def list_tasks(self) -> list[dict[str, Any]]:
        """Fetch all tasks ordered by ID descending."""
        query = """
            SELECT id, title, description, status, priority, project_id, assignee_id, created_at, updated_at
            FROM tasks
            ORDER BY id DESC;
        """
        try:
            with self._get_connection() as conn:
                cursor = conn.cursor()
                cursor.execute(query)
                rows = cursor.fetchall()
                return [
                    {
                        "id": int(r[0]),
                        "title": str(r[1]),
                        "description": str(r[2]),
                        "status": str(r[3]),
                        "priority": str(r[4]),
                        "project_id": int(r[5]),
                        "assignee_id": int(r[6]),
                        "created_at": r[7].isoformat() if r[7] is not None else None,
                        "updated_at": r[8].isoformat() if r[8] is not None else None,
                    }
                    for r in rows
                ]
        except pyodbc.Error as exc:
            logger.exception("Database error in list_tasks: %s", exc)
            raise
