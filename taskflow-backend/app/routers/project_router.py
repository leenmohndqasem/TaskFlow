from fastapi import APIRouter, Depends, HTTPException, status
from pymongo.errors import PyMongoError
import pyodbc

from app.services.task_facade import TaskFacade

router = APIRouter(prefix="/users", tags=["User Profiles & Aggregation"])


def get_task_facade() -> TaskFacade:
    """Dependency provider overridden in main.py."""
    raise NotImplementedError("TaskFacade dependency is not configured.")


@router.get("/{username}/profile/", status_code=status.HTTP_200_OK)
def get_user_profile(
    username: str,
    facade: TaskFacade = Depends(get_task_facade),
) -> dict:
    """Retrieve aggregated user profile combining SQL Server data and MongoDB logs."""
    try:
        profile = facade.get_aggregated_user_profile(username=username)
        if profile is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"User '{username}' not found.",
            )
        return profile
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="SQL Server error while fetching user profile.",
        ) from exc
    except PyMongoError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="MongoDB error while fetching user audit logs.",
        ) from exc
