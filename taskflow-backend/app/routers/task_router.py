from fastapi import APIRouter, Depends, HTTPException, status
from pymongo.errors import PyMongoError
import pyodbc

from app.models.task_schemas import (
    CommentCreateSchema,
    TaskCreateSchema,
    TaskStatusUpdateSchema,
)
from app.services.task_facade import TaskFacade

router = APIRouter(prefix="/tasks", tags=["Tasks & Dynamic Comments"])


def get_task_facade() -> TaskFacade:
    """Dependency provider overridden in main.py."""
    raise NotImplementedError("TaskFacade dependency is not configured.")


@router.get("/", status_code=status.HTTP_200_OK)
def list_tasks(facade: TaskFacade = Depends(get_task_facade)) -> list[dict]:
    """List all tasks from SQL Server."""
    try:
        return facade.list_tasks_workflow()
    except pyodbc.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="SQL Server error while fetching tasks.",
        ) from exc


@router.post("/", status_code=status.HTTP_201_CREATED)
def create_task(
    payload: TaskCreateSchema,
    facade: TaskFacade = Depends(get_task_facade),
) -> dict:
    """Create a new task in SQL Server with status 'Pending'."""
    try:
        return facade.create_task_workflow(
            title=payload.title,
            project_id=payload.project_id,
            assignee_id=payload.assignee_id,
            description=payload.description,
            priority=payload.priority,
            actor_username=payload.actor_username,
            metadata=payload.metadata,
        )
    except pyodbc.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="SQL Server error while creating task.",
        ) from exc
    except PyMongoError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="MongoDB error while logging task creation.",
        ) from exc


@router.patch("/{task_id}/status/", status_code=status.HTTP_200_OK)
def update_task_status(
    task_id: int,
    payload: TaskStatusUpdateSchema,
    facade: TaskFacade = Depends(get_task_facade),
) -> dict:
    """Update task status in SQL Server and record an audit log in MongoDB."""
    try:
        updated_task = facade.update_task_status_workflow(
            task_id=task_id,
            status=payload.status,
            actor_username=payload.actor_username,
            metadata=payload.metadata,
        )
        if updated_task is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Task with id={task_id} not found.",
            )
        return updated_task
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="SQL Server error while updating task status.",
        ) from exc
    except PyMongoError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="MongoDB error while logging task status update.",
        ) from exc


@router.get("/{task_id}/comments/", status_code=status.HTTP_200_OK)
def get_task_comments(
    task_id: int,
    facade: TaskFacade = Depends(get_task_facade),
) -> list[dict]:
    """Fetch dynamic discussion comments for a task from MongoDB."""
    try:
        return facade.get_task_comments_workflow(task_id=task_id)
    except PyMongoError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="MongoDB error while fetching task comments.",
        ) from exc


@router.post("/{task_id}/comments/", status_code=status.HTTP_201_CREATED)
def add_task_comment(
    task_id: int,
    payload: CommentCreateSchema,
    facade: TaskFacade = Depends(get_task_facade),
) -> dict:
    """Add a dynamic comment to a task in MongoDB."""
    try:
        return facade.add_task_comment_workflow(
            task_id=task_id,
            user_id=payload.user_id,
            username=payload.username,
            comment_text=payload.comment_text,
            attachments=payload.attachments,
        )
    except PyMongoError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="MongoDB error while saving task comment.",
        ) from exc
