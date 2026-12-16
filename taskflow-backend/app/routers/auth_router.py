from fastapi import APIRouter, Depends, HTTPException, status
from pymongo.errors import PyMongoError
import pyodbc

from app.models.user_schemas import UserCreateSchema
from app.services.task_facade import TaskFacade

router = APIRouter(prefix="/auth", tags=["Authentication & Users"])


def get_task_facade() -> TaskFacade:
    """Dependency provider overridden in main.py."""
    raise NotImplementedError("TaskFacade dependency is not configured.")


@router.post("/register/", status_code=status.HTTP_201_CREATED)
def register_user(
    payload: UserCreateSchema,
    facade: TaskFacade = Depends(get_task_facade),
) -> dict:
    """Register a new user in SQL Server and record audit event in MongoDB."""
    try:
        return facade.register_user_workflow(
            username=payload.username,
            email=payload.email,
            full_name=payload.full_name,
            role=payload.role,
            department_id=payload.department_id,
            metadata=payload.metadata,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except pyodbc.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="SQL Server database error while registering user.",
        ) from exc
    except PyMongoError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="MongoDB audit log error while registering user.",
        ) from exc
