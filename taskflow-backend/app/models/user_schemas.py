from typing import Any
from pydantic import BaseModel, Field


class UserCreateSchema(BaseModel):
    """Schema for registering a new user along with optional client/device metadata."""

    username: str = Field(..., min_length=3, max_length=100)
    email: str = Field(..., min_length=5, max_length=150)
    full_name: str = Field(..., min_length=2, max_length=150)
    role: str = Field(default="member", max_length=50)
    department_id: int | None = Field(default=None)
    metadata: dict[str, Any] = Field(default_factory=dict)


class UserResponseSchema(BaseModel):
    """Schema representing a user record returned by the API."""

    id: int
    username: str
    email: str
    full_name: str
    role: str
    department_id: int | None = None
    created_at: str | None = None
