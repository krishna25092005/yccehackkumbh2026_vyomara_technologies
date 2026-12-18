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


class DiffDockRequest(BaseModel):
    """Request payload for optional NVIDIA BioNeMo DiffDock molecular docking."""

    pdb_id: Literal["6M0J", "6VXX"] = "6M0J"
    chain_id: str | None = Field(default=None, max_length=2)
    site_start: int | None = Field(default=None, ge=1, le=1273)
    site_end: int | None = Field(default=None, ge=1, le=1273)
    ligand: str | None = Field(
        default=None,
        description="Small-molecule ligand as SMILES ('txt'), SDF, or MOL2 string.",
    )
    ligand_preset: Literal["nirmatrelvir", "camostat", "aspirin_control"] | None = Field(
        default=None,
        description="Optional curated probe ligand preset instead of custom ligand string.",
    )
    ligand_file_type: Literal["txt", "sdf", "mol2"] = "txt"
    num_poses: int = Field(default=5, ge=1, le=20)
    time_divisions: int = Field(default=20, ge=1, le=20)
    steps: int = Field(default=18, ge=1, le=18)


class GenMolRequest(BaseModel):
    """Request payload for optional NVIDIA BioNeMo GenMol candidate molecule generation."""

    smiles: str = Field(
        ...,
        min_length=3,
        description="SAFE/SMILES fragment prompt with optional masking block, e.g. 'C124CN3C1.S3(=O)(=O)CC.C4C#N.[*{15-25}]'",
    )
    num_molecules: int = Field(default=10, ge=1, le=100)
    temperature: float = Field(default=1.0, ge=0.01, le=10.0)
    noise: float = Field(default=1.0, ge=0.0, le=2.0)
    scoring: Literal["QED", "LogP"] = "QED"
    unique: bool = True
    filter_substructure: bool = False


class AblyTokenRequestBody(BaseModel):
    """Optional identity hints for minting a scoped Ably TokenRequest."""

    client_id: str | None = Field(default=None, max_length=128)
    display_name: str | None = Field(default=None, max_length=80)


class ChatRoomCreateRequest(BaseModel):
    """Create a new researcher discussion room."""

    name: str = Field(..., min_length=2, max_length=60)
    topic: str = Field(default="", max_length=140)
    description: str = Field(default="", max_length=300)
    room_id: str | None = Field(default=None, max_length=49)
    created_by: str | None = Field(default=None, max_length=80)


class ChatAttachment(BaseModel):
    """Optional PATHOSCOPE research artifact reference attached to a chat message."""

    kind: Literal["fasta_job", "simulation_run", "pdb_target", "mutation"]
    ref_id: str = Field(..., min_length=1, max_length=128)
    title: str = Field(..., min_length=1, max_length=140)
    subtitle: str | None = Field(default=None, max_length=200)
    metrics: dict[str, Any] = Field(default_factory=dict)
    route: str | None = Field(default=None, max_length=160)


class ChatMessageCreateRequest(BaseModel):
    """Post a message to a researcher group chat room and broadcast over Ably."""

    content: str = Field(..., min_length=1, max_length=4000)
    message_type: Literal["text", "finding", "system"] = "text"
    sender_id: str | None = Field(default=None, max_length=128)
    sender_name: str | None = Field(default=None, max_length=80)
    sender_role: str | None = Field(default=None, max_length=60)
    sender_org: str | None = Field(default=None, max_length=100)
    reply_to_id: str | None = Field(default=None, max_length=64)
    attachment: ChatAttachment | None = None


class ChatReactionRequest(BaseModel):
    """Toggle a peer-review reaction on a researcher group chat message."""

    reaction: Literal["verify", "flag", "insight", "ack"]
    actor_id: str | None = Field(default=None, max_length=128)


class NewPathogenRequest(BaseModel):
    """Characteristics of a newly identified pathogen, as the researcher has them.

    Every field is optional: researchers rarely have a complete picture of
    something they have just encountered. The matcher scores only what is
    supplied and reports how much of the trait space that covered.
    """

    name: str | None = Field(default=None, max_length=120, description="Working name or isolate label.")
    family: str | None = Field(default=None, max_length=80)
    genome_type: str | None = Field(default=None, max_length=20, description="e.g. ssRNA+, ssRNA-, dsDNA")
    envelope: str | None = Field(default=None, max_length=20, description="enveloped or non-enveloped")
    genome_length_kb: float | None = Field(default=None, gt=0, le=10000)
    primary_receptor: str | None = Field(default=None, max_length=30, description="Host entry receptor gene symbol.")
    replication_site: str | None = Field(default=None, max_length=20)
    entry_route: str | None = Field(default=None, max_length=30)
    transmission_mode: str | None = Field(default=None, max_length=30)
    host_reservoir: str | None = Field(default=None, max_length=30)
    r0: float | None = Field(default=None, ge=0, le=50, description="Basic reproduction number.")
    incubation_days: float | None = Field(default=None, gt=0, le=3650)
    case_fatality_pct: float | None = Field(default=None, ge=0, le=100)
    top_n: int = Field(default=5, ge=1, le=20)


class ScenarioSpec(BaseModel):
    """One named set of conditions to run the pathogen under."""

    label: str | None = Field(default=None, max_length=80, description="Shown on the comparison.")
    condition_ids: list[str] = Field(
        default_factory=list,
        max_length=12,
        description="Condition ids from /simulation/conditions, combined multiplicatively.",
    )


class ScenarioCompareRequest(BaseModel):
    """Run one pathogen across several host and environmental conditions.

    A baseline scenario is always added by the server, so the caller does not
    have to remember to ask for one and every delta has a stated reference.
    """

    pathogen_profile: str = Field(
        default="sars_cov_2_spike",
        max_length=40,
        description="A profile from /simulation/pathogens.",
    )
    scenarios: list[ScenarioSpec] = Field(default_factory=list, max_length=6)
    horizon_hours: float = Field(default=168.0, ge=24.0, le=720.0)
    antibody_escape: float = Field(default=0.20, ge=0.0, le=0.95)
    viability_factor: float = Field(default=0.95, ge=0.0, le=1.2)


class AssistantTurn(BaseModel):
    """One earlier turn of the OPaS AI conversation."""

    role: Literal["user", "assistant"]
    content: str = Field(default="", max_length=4000)


class AssistantAskRequest(BaseModel):
    """A researcher's question plus the snapshot of what they are looking at."""

    question: str = Field(..., min_length=1, max_length=2000)
    language: str = Field(default="en", max_length=12, description="Site language code, e.g. hi")
    context: dict[str, Any] | None = Field(
        default=None, description="Current workspace state: variants, organ loads, metrics"
    )
    history: list[AssistantTurn] = Field(default_factory=list, max_length=12)
