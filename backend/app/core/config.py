"""Application settings loaded from environment variables and .env."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Runtime settings for PATHOSCOPE MED-02 backend."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "PATHOSCOPE MED-02 Backend"
    APP_VERSION: str = "0.1.0"
    APP_ENV: str = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"
    CORS_ORIGINS: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
    )

    # Strict temporal holdout settings (zero future leakage)
    TEMPORAL_CUTOFF_DATE: str = "2021-10-31"
    ESM2_MODEL_NAME: str = "facebook/esm2_t6_8M_UR50D"
    USE_GPU: bool = True

    # Storage & directories
    DATA_RAW_DIR: Path = BACKEND_ROOT / "data" / "raw"
    DATA_CURATED_DIR: Path = BACKEND_ROOT / "data" / "curated"
    ARTIFACTS_DIR: Path = BACKEND_ROOT / "artifacts"
    LOCAL_UPLOAD_DIR: Path = BACKEND_ROOT / "storage" / "uploads"
    LOCAL_SQLITE_PATH: Path = BACKEND_ROOT / "storage" / "pathoscope.db"
    EVAL_REPORT_PATH: Path = BACKEND_ROOT / "EVAL_REPORT.md"

    # Database / Supabase settings
    DB_MODE: Literal["auto", "sqlite", "supabase"] = "auto"
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_STORAGE_BUCKET: str = "pathoscope-fasta"
    DATABASE_URL: str = ""

    @property
    def is_supabase_configured(self) -> bool:
        """Return True if Supabase REST credentials or Postgres URL are provided."""
        has_rest = bool(self.SUPABASE_URL.strip() and self.SUPABASE_SERVICE_ROLE_KEY.strip())
        has_pg = bool(self.DATABASE_URL.strip())
        return has_rest or has_pg

    @property
    def active_db_backend(self) -> str:
        """Resolve which persistence backend is active."""
        if self.DB_MODE == "sqlite":
            return "sqlite"
        if self.DB_MODE == "supabase":
            if not self.is_supabase_configured:
                raise RuntimeError(
                    "DB_MODE is 'supabase' but SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / DATABASE_URL are not set."
                )
            return "supabase"
        return "supabase" if self.is_supabase_configured else "sqlite"

    def ensure_directories(self) -> None:
        """Create required local runtime directories if missing."""
        for path in (
            self.DATA_RAW_DIR,
            self.DATA_CURATED_DIR,
            self.ARTIFACTS_DIR,
            self.LOCAL_UPLOAD_DIR,
            self.LOCAL_SQLITE_PATH.parent,
        ):
            path.mkdir(parents=True, exist_ok=True)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached settings instance with directories ensured."""
    settings = Settings()
    settings.ensure_directories()
    return settings
