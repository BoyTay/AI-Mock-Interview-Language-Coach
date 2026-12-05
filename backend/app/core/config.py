from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Compose injects these; a local .env is only a convenience outside Docker.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    # Must output 768 dimensions to fit question_bank.embedding.
    gemini_embedding_model: str = "gemini-embedding-001"
    # Longest wait for one Gemini call: text-only, and with a recording attached (longer to process).
    # Another address for the Gemini API; only the end-to-end test stack sets it, to reach a fake Gemini.
    gemini_base_url: str | None = None
    gemini_timeout_seconds: float = Field(default=45, gt=0)
    gemini_audio_timeout_seconds: float = Field(default=100, gt=0)
    # Comma-separated list of browser origins allowed to call the API.
    cors_origins: str = "http://localhost:5173"
    # Where spoken answers are stored. Compose mounts the audio_uploads volume here.
    upload_dir: str = "/app/uploads"
    # Days to keep recordings before the cleanup job deletes them; 0 keeps them forever.
    audio_retention_days: int = Field(default=90, ge=0)
    # Most AI gradings one user may request per minute and per 24 hours; 0 turns that limit off.
    ai_rate_limit_per_minute: int = Field(default=5, ge=0)
    ai_rate_limit_per_day: int = Field(default=50, ge=0)
    # Level for the JSON logs of the app.* loggers (DEBUG, INFO, WARNING, ERROR).
    log_level: str = "INFO"

    @property
    def sqlalchemy_url(self) -> str:
        # Compose passes a plain postgresql:// URL; select the psycopg 3 driver explicitly.
        if self.database_url.startswith("postgresql://"):
            return self.database_url.replace("postgresql://", "postgresql+psycopg://", 1)
        return self.database_url

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
