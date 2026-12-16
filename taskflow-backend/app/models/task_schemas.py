from typing import Any, Literal
from pydantic import BaseModel, Field


TaskStatusType = Literal["Pending", "In Progress", "Completed", "Blocked"]


class TaskCreateSchema(BaseModel):
    """Schema for creating a new task in SQL Server."""

    title: str = Field(..., min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=1000)
    priority: str = Field(default="Medium", max_length=50)
    project_id: int = Field(..., ge=1)
    assignee_id: int = Field(..., ge=1)
    actor_username: str | None = Field(default=None)
    metadata: dict[str, Any] = Field(default_factory=dict)


class TaskStatusUpdateSchema(BaseModel):
    """Schema for updating an existing task's status."""

    status: TaskStatusType
    actor_username: str | None = Field(default=None)
    metadata: dict[str, Any] = Field(default_factory=dict)


class CommentCreateSchema(BaseModel):
    """Schema for adding a dynamic comment to a task in MongoDB."""

    user_id: int | None = Field(default=None)
    username: str = Field(..., min_length=1, max_length=100)
    comment_text: str = Field(..., min_length=1, max_length=2000)
    attachments: list[dict[str, Any]] = Field(default_factory=list)
