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

    # NVIDIA BioNeMo NIM settings (OPTIONAL enhancement layer).
    # The core scored pipeline must never depend on these: ESM2 embeddings used
    # for the temporal-holdout score are computed LOCALLY so the run stays
    # deterministic, offline-capable and free of pretraining-leakage objections.
    #
    # Verified live against this account on 2026-12-18:
    #   DiffDock  POST {base}/biology/mit/diffdock          -> 200, synchronous (~3s)
    #   GenMol    POST {base}/biology/nvidia/genmol/generate -> 200, synchronous
    #   MolMIM    POST {base}/biology/nvidia/molmim/generate -> 400 DEGRADED
    # Hosted protein folding is NOT available: ESMFold and AlphaFold2 both
    # return 410 Gone (end of life 2026-08-25); OpenFold2/Boltz-2 return 404.
    NVIDIA_API_KEY: str = ""
    NVIDIA_NIM_HEALTH_BASE_URL: str = "https://health.api.nvidia.com/v1"
    ENABLE_BIONEMO_DOCKING: bool = True
    ENABLE_BIONEMO_GENMOL: bool = True
    BIONEMO_TIMEOUT_SECONDS: int = 300
    BIONEMO_MAX_POSES: int = 10

    # Small-molecule reference data (identity, properties, 3D conformers).
    # Public service, no key required; every lookup is cached under
    # artifacts/compounds/ so a demo can run with no network.
    COMPOUND_LOOKUP_TIMEOUT_SECONDS: int = 30
    COMPOUND_LOOKUP_ENABLED: bool = True

    # Ably Realtime (Researcher Group Chat)
    ABLY_API_KEY: str = ""
    ABLY_CHANNEL_PREFIX: str = "pathoscope:researchers"
    ABLY_TOKEN_TTL_SECONDS: int = 3600

    # OPaS AI assistant (OpenRouter). The key stays here: the browser calls
    # our own /assistant/ask, never OpenRouter directly.
    OPENROUTER_API_KEY: str = ""
    OPENROUTER_BASE_URL: str = "https://openrouter.ai/api/v1"
    # Comma-separated override; blank uses the free chain in app/ai/assistant.py.
    OPENROUTER_MODELS: str = ""
    OPENROUTER_MAX_TOKENS: int = 900
    OPENROUTER_TIMEOUT_SECONDS: float = 90.0
    OPENROUTER_APP_URL: str = "http://localhost:5173"

    # Database / Supabase settings
    DB_MODE: Literal["auto", "sqlite", "supabase"] = "auto"
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_STORAGE_BUCKET: str = "pathoscope-fasta"
    SUPABASE_JWKS_URL: str = ""
    AUTH_REQUIRED: bool = False
    DATABASE_URL: str = ""

    @property
    def is_openrouter_configured(self) -> bool:
        """Return True if an OpenRouter key is present for the OPaS AI assistant."""
        return self.OPENROUTER_API_KEY.strip().startswith("sk-or-")

    @property
    def is_supabase_configured(self) -> bool:
        """Return True if Supabase REST credentials or Postgres URL are provided."""
        has_rest = bool(self.SUPABASE_URL.strip() and self.SUPABASE_SERVICE_ROLE_KEY.strip())
        has_pg = bool(self.DATABASE_URL.strip())
        return has_rest or has_pg

    @property
    def effective_jwks_url(self) -> str:
        """Resolve Supabase JWKS endpoint URL if configured or derivable from SUPABASE_URL."""
        if self.SUPABASE_JWKS_URL.strip():
            return self.SUPABASE_JWKS_URL.strip()
        if self.SUPABASE_URL.strip():
            return f"{self.SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json"
        return ""

    @property
    def is_bionemo_available(self) -> bool:
        """Return True if an NVIDIA NIM key is present for optional enhancements."""
        return bool(self.NVIDIA_API_KEY.strip())

    @property
    def is_ably_configured(self) -> bool:
        """Return True if an Ably API key (`appId.keyId:secret`) is configured."""
        raw = self.ABLY_API_KEY.strip()
        return bool(raw and ":" in raw and "." in raw.split(":", 1)[0])

    @property
    def bionemo_docking_enabled(self) -> bool:
        """Return True only if docking is both requested and credentialed."""
        return self.ENABLE_BIONEMO_DOCKING and self.is_bionemo_available

    @property
    def bionemo_genmol_enabled(self) -> bool:
        """Return True only if GenMol is both requested and credentialed."""
        return self.ENABLE_BIONEMO_GENMOL and self.is_bionemo_available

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
