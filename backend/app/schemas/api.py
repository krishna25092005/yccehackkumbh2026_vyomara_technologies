"""Typed request/response models for MED-02 FastAPI v1 API."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class AnalyzeFastaTextRequest(BaseModel):
    """JSON request body for analyzing raw FASTA text directly."""

    filename: str = Field(default="sequence_input.fasta", description="Logical FASTA filename")
    fasta_content: str = Field(..., min_length=5, description="Raw FASTA multi-sequence text")
    neutralization_rate: float = Field(default=0.35, ge=0.0, le=5.0)
    horizon_hours: float = Field(default=168.0, ge=24.0, le=720.0)


class SimulationRequest(BaseModel):
    """Live parameters controlling organ tropism & coupled within-host ODE kinetics."""

    pathogen_profile: Literal[
        "sars_cov_2_spike", "influenza", "nipah", "lassa", "bacterial_amr"
    ] = "sars_cov_2_spike"
    receptor_affinity: float = Field(default=1.0, ge=0.05, le=5.0)
    furin_cleavage_factor: float = Field(default=1.0, ge=0.5, le=3.0)
    neutralization_rate: float = Field(default=0.35, ge=0.0, le=5.0)
    antibody_escape: float = Field(default=0.20, ge=0.0, le=0.95)
    viability_factor: float = Field(default=0.95, ge=0.0, le=1.2)
    base_replication_rate: float = Field(default=0.95, ge=0.1, le=3.0)
    base_infection_rate: float = Field(default=0.36, ge=0.05, le=2.0)
    immune_onset_hours: float = Field(default=36.0, ge=6.0, le=168.0)
    systemic_transfer_scale: float = Field(default=1.0, ge=0.0, le=4.0)
    initial_nasal_load: float = Field(default=0.05, ge=0.0001, le=2.0)
    horizon_hours: float = Field(default=168.0, ge=24.0, le=720.0)
    custom_receptor_weights: dict[str, float] | None = None
    include_wildtype_comparison: bool = True
    job_id: str | None = None


class ScenarioItem(BaseModel):
    """Named scenario for side-by-side ODE comparison."""

    name: str
    params: SimulationRequest


class WhatIfSimulationRequest(BaseModel):
    """Batch scenario comparison request."""

    scenarios: list[ScenarioItem] = Field(..., min_length=1, max_length=6)


class HealthResponse(BaseModel):
    """Backend health & readiness payload."""

    status: str
    app_name: str
    version: str
    temporal_cutoff_date: str
    esm2_model: str
    gpu_available: bool
    gpu_name: str | None
    db_backend: str
    supabase_configured: bool
    artifacts_ready: bool
    extra: dict[str, Any] = Field(default_factory=dict)
