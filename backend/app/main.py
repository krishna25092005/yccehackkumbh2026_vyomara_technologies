"""FastAPI application entrypoint for PATHOSCOPE MED-02."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import router as v1_router
from app.core.config import get_settings
from app.core.logging import configure_logging, get_logger

logger = get_logger("app.main")


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    configure_logging(debug=settings.DEBUG)
    settings.ensure_directories()
    logger.info(
        "Starting %s (cutoff=%s, db_backend=%s)",
        settings.APP_NAME,
        settings.TEMPORAL_CUTOFF_DATE,
        settings.active_db_backend,
    )
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description=(
            "MED-02 Predictive Pathogen Escape, Host-Entry & In-Body Tropism Simulator API. "
            "Includes FASTA/decoy separation, pre-cutoff temporal ESM2 escape & AMR scoring, "
            "HPA/GTEx organ tropism mapping, SciPy coupled ODE kinetics, and conserved vulnerability targeting."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(v1_router, prefix=settings.API_V1_PREFIX)

    @app.get("/", tags=["System"])
    def root() -> dict[str, str]:
        return {
            "service": settings.APP_NAME,
            "version": settings.APP_VERSION,
            "docs": "/docs",
            "api_prefix": settings.API_V1_PREFIX,
        }

    return app


app = create_app()
