from datetime import datetime, timezone
import logging
from typing import Any

from pymongo import MongoClient, DESCENDING
from pymongo.errors import PyMongoError

logger = logging.getLogger(__name__)


class MongoDBRepository:
    """Repository managing dynamic audit logs, device metadata, and task discussions in MongoDB."""

    def __init__(self, mongo_uri: str, db_name: str) -> None:
        """Initialize MongoDB client and collections."""
        self.client: MongoClient = MongoClient(mongo_uri, serverSelectionTimeoutMS=5000)
        self.db = self.client[db_name]
        self.audit_logs = self.db["audit_logs"]
        self.task_comments = self.db["task_comments"]

    def log_event(
        self,
        user_id: int | None,
        username: str,
        action: str,
        entity_type: str,
        entity_id: int | str | None,
        metadata: dict[str, Any] | None = None,
    ) -> str:
        """Save a security/activity audit log entry and return inserted document ID."""
        document = {
            "user_id": user_id,
            "username": username,
            "action": action,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "metadata": metadata or {},
            "timestamp": datetime.now(timezone.utc),
        }
        try:
            result = self.audit_logs.insert_one(document)
            doc_id = str(result.inserted_id)
            logger.info("Logged MongoDB event action=%s user=%s id=%s", action, username, doc_id)
            return doc_id
        except PyMongoError as exc:
            logger.exception("MongoDB error in log_event: %s", exc)
            raise

    def add_task_comment(
        self,
        task_id: int,
        user_id: int | None,
        username: str,
        comment_text: str,
        attachments: list[dict[str, Any]] | None = None,
    ) -> str:
        """Save a dynamic discussion comment with optional attachments for a task."""
        document = {
            "task_id": task_id,
            "user_id": user_id,
            "username": username,
            "comment_text": comment_text,
            "attachments": attachments or [],
            "created_at": datetime.now(timezone.utc),
        }
        try:
            result = self.task_comments.insert_one(document)
            doc_id = str(result.inserted_id)
            logger.info("Added task comment task_id=%s id=%s", task_id, doc_id)
            return doc_id
        except PyMongoError as exc:
            logger.exception("MongoDB error in add_task_comment: %s", exc)
            raise

    def get_user_logs(self, username: str, limit: int = 20) -> list[dict[str, Any]]:
        """Retrieve recent audit logs for a specific user."""
        try:
            cursor = (
                self.audit_logs.find({"username": username})
                .sort("timestamp", DESCENDING)
                .limit(limit)
            )
            logs: list[dict[str, Any]] = []
            for doc in cursor:
                logs.append(
                    {
                        "id": str(doc.get("_id")),
                        "user_id": doc.get("user_id"),
                        "username": doc.get("username"),
                        "action": doc.get("action"),
                        "entity_type": doc.get("entity_type"),
                        "entity_id": doc.get("entity_id"),
                        "metadata": doc.get("metadata", {}),
                        "timestamp": doc["timestamp"].isoformat() if doc.get("timestamp") else None,
                    }
                )
            return logs
        except PyMongoError as exc:
            logger.exception("MongoDB error in get_user_logs: %s", exc)
            raise

    def get_task_comments(self, task_id: int) -> list[dict[str, Any]]:
        """Retrieve all discussion comments for a task ordered chronologically."""
        try:
            cursor = self.task_comments.find({"task_id": task_id}).sort("created_at", 1)
            comments: list[dict[str, Any]] = []
            for doc in cursor:
                comments.append(
                    {
                        "id": str(doc.get("_id")),
                        "task_id": doc.get("task_id"),
                        "user_id": doc.get("user_id"),
                        "username": doc.get("username"),
                        "comment_text": doc.get("comment_text"),
                        "attachments": doc.get("attachments", []),
                        "created_at": doc["created_at"].isoformat() if doc.get("created_at") else None,
                    }
                )
            return comments
        except PyMongoError as exc:
            logger.exception("MongoDB error in get_task_comments: %s", exc)
            raise
