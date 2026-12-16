from pydantic import BaseModel, Field


class ProjectCreateSchema(BaseModel):
    """Schema for creating a new project."""

    name: str = Field(..., min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=500)
    department_id: int | None = Field(default=None)
    owner_id: int | None = Field(default=None)


class ProjectResponseSchema(BaseModel):
    """Schema representing a project record."""

    id: int
    name: str
    description: str | None = None
    department_id: int | None = None
    owner_id: int | None = None
    created_at: str | None = None
