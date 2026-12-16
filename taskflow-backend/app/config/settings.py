from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded strictly from environment variables."""

    app_name: str = "TaskFlow Enterprise"
    api_v1_prefix: str = "/api/v1"
    sqlserver_connection_string: str
    mongo_uri: str
    mongo_db_name: str = "taskflow_logs"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
