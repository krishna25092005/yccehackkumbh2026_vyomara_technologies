"""PATHOSCOPE MED-02 FastAPI v1 REST API endpoints."""

from __future__ import annotations

import hashlib
import json
import time
import uuid
from dataclasses import asdict
from typing import Annotated, Any

import numpy as np
import pandas as pd
import torch
from fastapi import (
    APIRouter,
    Body,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
)
from fastapi.responses import FileResponse, PlainTextResponse

from app.bionemo.nim_client import (
    BioNeMoAPIError,
    BioNeMoDisabledError,
    dock_target_ligand,
    get_bionemo_status,
    run_genmol_generate,
)
from app.chat.ably_service import (
    AblyDisabledError,
    AblyServiceError,
    channel_name_for_room,
    create_ably_token_request,
    get_ably_status,
    normalize_room_id,
    publish_chat_event,
)
from app.compounds import (
    CompoundNotFoundError,
    CompoundServiceError,
    get_compound,
    get_conformer_sdf,
    search_compounds,
)
from app.core.auth import (
    AuthenticatedUser,
    get_optional_user,
    require_authenticated_user,
)
from app.core.config import get_settings
from app.core.logging import get_logger
from app.core.provenance import DATA_SOURCES
from app.db.repository import get_repository
from app.pathogens import TRAIT_WEIGHTS, list_reference_pathogens, match_pathogen
from app.pathogens.catalog import organ_vocabulary, simulatable_organs, trait_vocabulary
from app.reports import build_eval_report_pdf
from app.ml.inference import SequenceAnalysisResult, analyze_fasta_sequences
from app.ai import AssistantUnavailable, answer_question, assistant_status
from app.schemas.api import (
    AblyTokenRequestBody,
    AnalyzeFastaTextRequest,
    AssistantAskRequest,
    ChatMessageCreateRequest,
    NewPathogenRequest,
    ScenarioCompareRequest,
    ChatReactionRequest,
    ChatRoomCreateRequest,
    DiffDockRequest,
    GenMolRequest,
    HealthResponse,
    SimulationRequest,
    WhatIfSimulationRequest,
)
from app.simulation.conditions import MODELLING_DISCLAIMER, list_conditions
from app.simulation.ode_simulator import SimulationParams, run_coupled_ode_simulation
from app.simulation.scenarios import compare_scenarios, list_pathogen_profiles
from app.tropism.receptor_mapper import (
    compute_organ_tropism_map,
    load_organ_receptor_table,
)
from app.vulnerability.finder import (
    build_3dmol_heatmap,
    find_conserved_vulnerability_regions,
)

logger = get_logger(__name__)

router = APIRouter()


def _to_native(obj: Any) -> Any:
    """Recursively convert NumPy/pandas scalars into JSON-native Python primitives."""
    if isinstance(obj, dict):
        return {str(k): _to_native(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_to_native(v) for v in obj]
    if isinstance(obj, np.generic):
        return obj.item()
    return obj


def _stage_timing(started: float | None, record_count: int) -> dict[str, Any]:
    """How long this request actually took, for the live stage gate."""
    if started is None:
        return {}
    elapsed_ms = (time.perf_counter() - started) * 1000.0
    return {
        "processing_ms": round(elapsed_ms, 1),
        "records_per_second": round(record_count / max(elapsed_ms / 1000.0, 1e-6), 1),
        "stage_gate_seconds": 10.0,
        "within_stage_gate": elapsed_ms <= 10_000.0,
    }


def _build_fasta_job_response(
    *,
    filename: str,
    raw_bytes: bytes,
    results: list[SequenceAnalysisResult],
    neutralization_rate: float = 0.35,
    horizon_hours: float = 168.0,
    user: AuthenticatedUser | None = None,
    started: float | None = None,
) -> dict[str, Any]:
    job_id = str(uuid.uuid4())
    fasta_sha256 = hashlib.sha256(raw_bytes).hexdigest()
    repo = get_repository()
    storage_path = repo.store_fasta_blob(job_id, filename, raw_bytes)

    threats = [r for r in results if r.classification == "threat"]
    decoys = [r for r in results if r.classification == "neutral_decoy"]
    non_viable = [r for r in results if r.classification == "non_viable"]

    # Pick highest-priority viable viral/pathogen threat to drive live organ ODE curves
    viral_threats = [r for r in threats if r.pathogen_match == "sars_cov_2_spike"]
    lead = max(
        viral_threats or threats or results,
        key=lambda r: (r.classification == "threat", r.aggregate_escape_risk * r.viability_score),
    )

    supported_profiles = {"sars_cov_2_spike", "influenza", "nipah", "lassa", "bacterial_amr"}
    sim_params = SimulationParams(
        pathogen_profile=lead.pathogen_match if lead.pathogen_match in supported_profiles else "sars_cov_2_spike",
        receptor_affinity=lead.receptor_affinity_multiplier,
        furin_cleavage_factor=lead.furin_cleavage_multiplier,
        neutralization_rate=neutralization_rate,
        antibody_escape=lead.neutralization_escape_factor,
        viability_factor=lead.viability_score,
        horizon_hours=horizon_hours,
    )
    ode_result = run_coupled_ode_simulation(sim_params, include_wildtype_comparison=True)

    # Identify conserved target regions intact in the lead isolate
    lead_mut_sites = [m.site for m in lead.mutations] if lead.pathogen_match == "sars_cov_2_spike" else []
    conserved = find_conserved_vulnerability_regions(
        top_n=8,
        user_mutated_sites=lead_mut_sites,
    )
    heatmap_3d = build_3dmol_heatmap(
        pdb_id="6M0J",
        user_mutations=[asdict(m) for m in lead.mutations] if lead.pathogen_match == "sars_cov_2_spike" else None,
    )

    payload: dict[str, Any] = _to_native(
        {
            "job_id": job_id,
            "user_id": user.user_id if user else None,
            "filename": filename,
            "storage_path": storage_path,
            "fasta_sha256": fasta_sha256,
            "lead_isolate_id": lead.record_id,
            "summary": {
                "total_records": len(results),
                "threats": len(threats),
                "neutral_decoys": len(decoys),
                "non_viable": len(non_viable),
                "unmatched": sum(1 for r in results if r.classification == "unmatched"),
                # MED-02 HC-3 asks for 50-200 blind sequences inside 10 s on a
                # local CPU. Measured here so the gate is shown, not claimed.
                **_stage_timing(started, len(results)),
            },
            "sequences": [asdict(r) for r in results],
            "live_organ_simulation": ode_result,
            "conserved_vulnerabilities": conserved,
            "protein_3dmol_heatmap": heatmap_3d,
        }
    )
    repo.save_analysis_job(
        payload,
        user_id=user.user_id if user else None,
        actor=(user.email or user.user_id) if user else "system",
    )
    return payload


@router.get("/health", response_model=HealthResponse, tags=["System"])
def health_check() -> HealthResponse:
    """Return service health, GPU availability, DB mode, and model artifact status."""
    settings = get_settings()
    art = settings.ARTIFACTS_DIR
    required_files = [
        "escape_classifier.joblib",
        "viability_regressor.joblib",
        "ace2_affinity_regressor.joblib",
        "bacterial_amr_classifier.joblib",
        "esm2_spike_site_features.npz",
        "evaluation_metrics.json",
    ]
    artifacts_ready = all((art / f).exists() for f in required_files)
    gpu_avail = bool(torch.cuda.is_available())
    gpu_name = torch.cuda.get_device_name(0) if gpu_avail else None
    repo = get_repository()
    return HealthResponse(
        status="ok",
        app_name=settings.APP_NAME,
        version=settings.APP_VERSION,
        temporal_cutoff_date=settings.TEMPORAL_CUTOFF_DATE,
        esm2_model=settings.ESM2_MODEL_NAME,
        gpu_available=gpu_avail,
        gpu_name=gpu_name,
        db_backend=repo.backend,
        supabase_configured=settings.is_supabase_configured,
        artifacts_ready=artifacts_ready,
        extra={
            "eval_report_exists": settings.EVAL_REPORT_PATH.exists(),
            "bionemo_docking_enabled": settings.bionemo_docking_enabled,
            "bionemo_genmol_enabled": settings.bionemo_genmol_enabled,
            "ably_chat_enabled": settings.is_ably_configured,
        },
    )


@router.get("/auth/me", tags=["Auth"])
def get_authenticated_profile(
    user: Annotated[AuthenticatedUser, Depends(require_authenticated_user)],
) -> dict[str, Any]:
    """Verify Supabase JWT and return the authenticated researcher's profile."""
    profile = get_repository().get_profile(user.user_id)
    return {
        "user_id": user.user_id,
        "email": user.email,
        "role": user.role,
        "full_name": user.full_name,
        "profile": profile,
    }


@router.post("/sequences/analyze", tags=["Sequence Lab"])
async def analyze_fasta_upload(
    file: Annotated[UploadFile, File(...)],
    neutralization_rate: Annotated[float, Form()] = 0.35,
    horizon_hours: Annotated[float, Form()] = 168.0,
    user: Annotated[AuthenticatedUser | None, Depends(get_optional_user)] = None,
) -> dict[str, Any]:
    """Upload a viral or bacterial FASTA file (including blind mutant mixtures) for full analysis."""
    started = time.perf_counter()
    raw_bytes = await file.read()
    if not raw_bytes.strip():
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    try:
        results = analyze_fasta_sequences(raw_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return _build_fasta_job_response(
        filename=file.filename or "upload.fasta",
        raw_bytes=raw_bytes,
        results=results,
        neutralization_rate=neutralization_rate,
        horizon_hours=horizon_hours,
        user=user,
        started=started,
    )


@router.post("/sequences/analyze-text", tags=["Sequence Lab"])
def analyze_fasta_text(
    req: AnalyzeFastaTextRequest,
    user: Annotated[AuthenticatedUser | None, Depends(get_optional_user)] = None,
) -> dict[str, Any]:
    """Analyze pasted FASTA text directly via JSON."""
    started = time.perf_counter()
    raw_bytes = req.fasta_content.encode("utf-8")
    try:
        results = analyze_fasta_sequences(raw_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return _build_fasta_job_response(
        filename=req.filename,
        raw_bytes=raw_bytes,
        results=results,
        neutralization_rate=req.neutralization_rate,
        horizon_hours=req.horizon_hours,
        user=user,
        started=started,
    )


@router.post("/sequences/analyze-sample", tags=["Sequence Lab"])
def analyze_sample_blind_fasta(
    neutralization_rate: float = Query(default=0.35, ge=0.0, le=5.0),
    user: Annotated[AuthenticatedUser | None, Depends(get_optional_user)] = None,
) -> dict[str, Any]:
    """Run one-click live stage demo on the curated blind mutant + decoy FASTA."""
    started = time.perf_counter()
    settings = get_settings()
    sample_path = settings.DATA_CURATED_DIR / "sample_blind_test.fasta"
    if not sample_path.exists():
        raise HTTPException(status_code=404, detail="Sample blind FASTA not found.")
    raw_bytes = sample_path.read_bytes()
    results = analyze_fasta_sequences(raw_bytes)
    return _build_fasta_job_response(
        filename=sample_path.name,
        raw_bytes=raw_bytes,
        results=results,
        neutralization_rate=neutralization_rate,
        user=user,
        started=started,
    )


@router.get("/sequences/jobs", tags=["Sequence Lab"])
def list_sequence_jobs(
    limit: int = Query(default=20, ge=1, le=100),
    mine_only: bool = Query(default=False),
    user: Annotated[AuthenticatedUser | None, Depends(get_optional_user)] = None,
) -> dict[str, Any]:
    """List recent FASTA analysis jobs."""
    repo = get_repository()
    uid = user.user_id if (mine_only and user is not None) else None
    return {"jobs": repo.list_analysis_jobs(limit=limit, user_id=uid)}


@router.get("/sequences/jobs/{job_id}", tags=["Sequence Lab"])
def get_sequence_job(job_id: str) -> dict[str, Any]:
    """Fetch complete stored analysis results for a given job_id."""
    repo = get_repository()
    job = repo.get_analysis_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
    return job


@router.get("/sequences/jobs/{job_id}/sequences", tags=["Sequence Lab"])
def get_sequence_job_metadata(job_id: str) -> dict[str, Any]:
    """Fetch per-sequence normalized metadata rows stored for a given job_id."""
    rows = get_repository().list_sequence_metadata(job_id)
    if not rows:
        raise HTTPException(status_code=404, detail=f"No sequence metadata found for job '{job_id}'.")
    return {"job_id": job_id, "count": len(rows), "sequences": rows}


@router.get("/tropism/organs", tags=["Organ Explorer"])
def get_organ_tropism(
    pathogen_profile: str = Query(default="sars_cov_2_spike"),
    receptor_affinity: float = Query(default=1.0, ge=0.05, le=5.0),
    furin_cleavage_factor: float = Query(default=1.0, ge=0.5, le=3.0),
) -> dict[str, Any]:
    """Return HPA + GTEx receptor expression and mapped entry tropism across all 5 organs."""
    return compute_organ_tropism_map(
        pathogen_profile=pathogen_profile,
        receptor_affinity_multiplier=receptor_affinity,
        furin_cleavage_multiplier=furin_cleavage_factor,
    )


@router.get("/tropism/receptors", tags=["Organ Explorer"])
def list_receptor_expression_table(
    organ: str | None = Query(default=None),
    gene_symbol: str | None = Query(default=None),
) -> dict[str, Any]:
    """Return raw curated HPA Consensus + GTEx + Normal IHC receptor rows with provenance."""
    df = load_organ_receptor_table()
    if organ:
        df = df[df["organ"] == organ.lower()]
    if gene_symbol:
        df = df[df["gene_symbol"] == gene_symbol.upper()]
    records = df.where(pd.notna(df), None).to_dict(orient="records")
    return {"count": len(records), "records": records}


@router.post("/simulation/run", tags=["Simulation Lab"])
def run_ode_simulation(req: SimulationRequest) -> dict[str, Any]:
    """Solve coupled 5-organ ODEs dynamically for interactive parameter sliders."""
    params = SimulationParams(
        pathogen_profile=req.pathogen_profile,
        receptor_affinity=req.receptor_affinity,
        furin_cleavage_factor=req.furin_cleavage_factor,
        neutralization_rate=req.neutralization_rate,
        antibody_escape=req.antibody_escape,
        viability_factor=req.viability_factor,
        base_replication_rate=req.base_replication_rate,
        base_infection_rate=req.base_infection_rate,
        immune_onset_hours=req.immune_onset_hours,
        systemic_transfer_scale=req.systemic_transfer_scale,
        initial_nasal_load=req.initial_nasal_load,
        horizon_hours=req.horizon_hours,
    )
    solve_started = time.perf_counter()
    out = run_coupled_ode_simulation(
        params,
        custom_receptor_weights=req.custom_receptor_weights,
        include_wildtype_comparison=req.include_wildtype_comparison,
    )
    # MED-02 HC-2 wants every slider move re-solved live; the measured solve time
    # travels with the result so the UI can show it rather than assert it.
    out["solver_ms"] = round((time.perf_counter() - solve_started) * 1000.0, 1)
    out["solver_budget_ms"] = 200.0
    sim_id = str(uuid.uuid4())
    out["simulation_id"] = sim_id
    get_repository().save_simulation_run(
        sim_id=sim_id,
        pathogen_profile=req.pathogen_profile,
        parameters=out["parameters"],
        dominant_organ=out["simulation"]["dominant_organ"],
        total_auc=out["simulation"]["total_systemic_auc"],
        organ_metrics=out["simulation"]["organ_metrics"],
        job_id=req.job_id,
    )
    return out


@router.post("/simulation/what-if", tags=["Simulation Lab"])
def run_what_if_scenarios(req: WhatIfSimulationRequest) -> dict[str, Any]:
    """Run multiple ODE parameter scenarios side-by-side for comparative plotting."""
    results = []
    for item in req.scenarios:
        r = item.params
        params = SimulationParams(
            pathogen_profile=r.pathogen_profile,
            receptor_affinity=r.receptor_affinity,
            furin_cleavage_factor=r.furin_cleavage_factor,
            neutralization_rate=r.neutralization_rate,
            antibody_escape=r.antibody_escape,
            viability_factor=r.viability_factor,
            base_replication_rate=r.base_replication_rate,
            base_infection_rate=r.base_infection_rate,
            immune_onset_hours=r.immune_onset_hours,
            systemic_transfer_scale=r.systemic_transfer_scale,
            initial_nasal_load=r.initial_nasal_load,
            horizon_hours=r.horizon_hours,
        )
        sim = run_coupled_ode_simulation(
            params,
            custom_receptor_weights=r.custom_receptor_weights,
            include_wildtype_comparison=False,
        )
        results.append({"name": item.name, **sim})
    return {"scenario_count": len(results), "scenarios": results}


@router.get("/vulnerability/targets", tags=["Conserved Targets"])
def get_conserved_vulnerability_targets(
    top_n: int = Query(default=8, ge=1, le=20),
    window_size: int = Query(default=15, ge=5, le=40),
    mutated_sites: str | None = Query(default=None, description="Comma-separated mutated residue positions"),
) -> dict[str, Any]:
    """Identify conserved low-escape target sites and orthogonal therapeutic cocktails."""
    parsed_sites: list[int] = []
    if mutated_sites:
        for tok in mutated_sites.split(","):
            tok = tok.strip()
            if tok.isdigit():
                parsed_sites.append(int(tok))
    return find_conserved_vulnerability_regions(
        top_n=top_n,
        window_size=window_size,
        user_mutated_sites=parsed_sites,
    )


@router.get("/visualization/3dmol", tags=["3D Visualization"])
def get_3dmol_heatmap(
    pdb_id: str = Query(default="6M0J"),
    job_id: str | None = Query(default=None),
) -> dict[str, Any]:
    """Return residue-level escape & conservation color heatmap payload for 3Dmol.js."""
    user_muts: list[dict[str, Any]] | None = None
    if job_id:
        job = get_repository().get_analysis_job(job_id)
        if job is None:
            raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
        lead_id = job.get("lead_isolate_id")
        for seq in job.get("sequences", []):
            if seq.get("record_id") == lead_id and seq.get("pathogen_match") == "sars_cov_2_spike":
                user_muts = seq.get("mutations")
                break
    return build_3dmol_heatmap(pdb_id=pdb_id, user_mutations=user_muts)


@router.get("/visualization/pdb/{pdb_id}", tags=["3D Visualization"])
def get_pdb_structure_file(pdb_id: str) -> FileResponse:
    """Serve cached RCSB PDB structure file (6M0J or 6VXX) for 3Dmol.js."""
    settings = get_settings()
    clean_id = pdb_id.upper()
    if clean_id not in {"6M0J", "6VXX"}:
        raise HTTPException(status_code=404, detail="Supported PDB structures are 6M0J and 6VXX.")
    pdb_path = settings.DATA_CURATED_DIR / "structures" / f"{clean_id}.pdb"
    if not pdb_path.exists():
        raise HTTPException(status_code=404, detail=f"{clean_id}.pdb not found.")
    return FileResponse(path=pdb_path, media_type="chemical/x-pdb", filename=f"{clean_id}.pdb")


@router.get("/evaluation/metrics", tags=["Evaluation & Audit"])
def get_evaluation_metrics() -> dict[str, Any]:
    """Return temporal-holdout AUROC/Recall metrics, random baselines, and VOC neutralization evidence."""
    settings = get_settings()
    metrics_path = settings.ARTIFACTS_DIR / "evaluation_metrics.json"
    if not metrics_path.exists():
        raise HTTPException(status_code=404, detail="Evaluation metrics not generated yet.")
    metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
    voc_csv = settings.DATA_CURATED_DIR / "biontech_voc_neutralization.csv"
    voc_rows = pd.read_csv(voc_csv).to_dict(orient="records") if voc_csv.exists() else []
    metrics["biontech_voc_neutralization_evidence"] = voc_rows
    return metrics


@router.get("/evaluation/time-machine", tags=["Evaluation & Audit"])
def get_time_machine_replay() -> dict[str, Any]:
    """Replay the retrospective holdout: where the frozen model ranked Omicron's mutations.

    Written by the training run from the same split the AUROC is computed on, so
    the replay and the headline metric can never describe different experiments.
    """
    path = get_settings().ARTIFACTS_DIR / "time_machine_replay.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Run training/evaluation first.")
    return json.loads(path.read_text(encoding="utf-8"))


@router.get("/evaluation/leakage-audit", tags=["Evaluation & Audit"])
def get_leakage_audit() -> dict[str, Any]:
    """Return cryptographic Zero Data Leakage audit proof and dataset manifest checksums."""
    settings = get_settings()
    metrics_path = settings.ARTIFACTS_DIR / "evaluation_metrics.json"
    manifest_path = settings.DATA_CURATED_DIR / "dataset_manifest.json"
    if not metrics_path.exists():
        raise HTTPException(status_code=404, detail="Run training/evaluation first.")
    metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    return {
        "temporal_cutoff_date": settings.TEMPORAL_CUTOFF_DATE,
        "leakage_audits": metrics.get("leakage_audits", {}),
        "dataset_manifest_sha256": manifest.get("curated_checksums_sha256", {}),
        "sources": manifest.get("sources", {}),
    }


@router.get("/evaluation/report", tags=["Evaluation & Audit"])
def get_eval_report_markdown(download: bool = Query(default=False)) -> Any:
    """Return generated EVAL_REPORT.md content or downloadable markdown file."""
    settings = get_settings()
    report_path = settings.EVAL_REPORT_PATH
    if not report_path.exists():
        raise HTTPException(status_code=404, detail="EVAL_REPORT.md has not been generated yet.")
    if download:
        return FileResponse(path=report_path, media_type="text/markdown", filename="EVAL_REPORT.md")
    return PlainTextResponse(content=report_path.read_text(encoding="utf-8"), media_type="text/markdown")


@router.get("/evaluation/report.pdf", tags=["Evaluation & Audit"])
def get_eval_report_pdf(download: bool = Query(default=False)) -> Any:
    """Return the evaluation report as a typeset PDF.

    Built from the same markdown the report endpoint serves, and rebuilt only
    when that markdown is newer than the last PDF, so repeated views during a
    demo are a file read rather than a re-render.
    """
    settings = get_settings()
    report_path = settings.EVAL_REPORT_PATH
    if not report_path.exists():
        raise HTTPException(status_code=404, detail="EVAL_REPORT.md has not been generated yet.")

    pdf_path = settings.ARTIFACTS_DIR / "EVAL_REPORT.pdf"
    stale = not pdf_path.exists() or pdf_path.stat().st_mtime < report_path.stat().st_mtime
    if stale:
        try:
            build_eval_report_pdf(report_path, pdf_path)
        except Exception as exc:  # noqa: BLE001 - surfaced to the caller below
            logger.exception("Failed to render EVAL_REPORT.pdf")
            raise HTTPException(status_code=500, detail=f"Could not render PDF: {exc}") from exc

    return FileResponse(
        path=pdf_path,
        media_type="application/pdf",
        filename="PATHOSCOPE_EVAL_REPORT.pdf" if download else None,
        content_disposition_type="attachment" if download else "inline",
    )


@router.get("/audit/logs", tags=["Evaluation & Audit"])
def get_audit_logs(limit: int = Query(default=50, ge=1, le=200)) -> dict[str, Any]:
    """Return recent data provenance & analysis audit log entries."""
    return {"logs": get_repository().list_audit_logs(limit=limit)}


@router.get("/datasets", tags=["Evaluation & Audit"])
def list_curated_datasets() -> dict[str, Any]:
    """Return dataset provenance records synced from curated manifest."""
    repo = get_repository()
    rows = repo.list_datasets()
    if not rows:
        repo.sync_datasets_from_manifest()
        rows = repo.list_datasets()
    return {"count": len(rows), "datasets": rows}


@router.get("/evidence", tags=["Evaluation & Audit"])
def list_mutation_evidence(
    mutation: str | None = Query(default=None),
    domain: str | None = Query(default=None),
    source: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
) -> dict[str, Any]:
    """Return curated experimental DMS, VOC surveillance, and NCBI NDARO evidence records."""
    repo = get_repository()
    rows = repo.list_evidence_records(mutation=mutation, domain=domain, source=source, limit=limit)
    if not rows and not any((mutation, domain, source)):
        repo.sync_evidence_records()
        rows = repo.list_evidence_records(limit=limit)
    return {"count": len(rows), "records": rows}


@router.get("/simulation/runs", tags=["Simulation Lab"])
def list_saved_simulation_runs(
    limit: int = Query(default=20, ge=1, le=100),
    job_id: str | None = Query(default=None),
) -> dict[str, Any]:
    """List saved coupled multi-organ ODE simulation runs."""
    runs = get_repository().list_simulation_runs(limit=limit, job_id=job_id)
    return {"count": len(runs), "runs": runs}


@router.get("/simulation/runs/{sim_id}", tags=["Simulation Lab"])
def get_saved_simulation_run(sim_id: str) -> dict[str, Any]:
    """Fetch a previously saved coupled multi-organ ODE simulation run by ID."""
    run = get_repository().get_simulation_run(sim_id)
    if run is None:
        raise HTTPException(status_code=404, detail=f"Simulation run '{sim_id}' not found.")
    return run


@router.get("/bionemo/status", tags=["BioNeMo NIM"])
def bionemo_status() -> dict[str, Any]:
    """Return readiness of optional NVIDIA BioNeMo NIM endpoints (DiffDock & GenMol)."""
    return get_bionemo_status()


@router.post("/bionemo/diffdock", tags=["BioNeMo NIM"])
def run_bionemo_diffdock(
    req: DiffDockRequest,
    user: Annotated[AuthenticatedUser | None, Depends(get_optional_user)] = None,
) -> dict[str, Any]:
    """Dock a small-molecule ligand onto 6M0J or 6VXX via NVIDIA BioNeMo DiffDock NIM."""
    try:
        out = dock_target_ligand(
            pdb_id=req.pdb_id,
            chain_id=req.chain_id,
            site_start=req.site_start,
            site_end=req.site_end,
            ligand=req.ligand,
            ligand_preset=req.ligand_preset,
            ligand_file_type=req.ligand_file_type,
            num_poses=req.num_poses,
            time_divisions=req.time_divisions,
            steps=req.steps,
        )
    except BioNeMoDisabledError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except BioNeMoAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    get_repository().record_audit(
        event_type="bionemo_diffdock_completed",
        actor=(user.email or user.user_id) if user else "system",
        detail={
            "target": out["target"],
            "ligand": out["ligand"],
            "pose_count": out["pose_count"],
            "best_confidence": out["best_confidence"],
        },
    )
    return out


@router.post("/bionemo/genmol", tags=["BioNeMo NIM"])
def run_bionemo_genmol(
    req: GenMolRequest,
    user: Annotated[AuthenticatedUser | None, Depends(get_optional_user)] = None,
) -> dict[str, Any]:
    """Generate candidate molecules from a SAFE/SMILES prompt via NVIDIA GenMol NIM."""
    try:
        out = run_genmol_generate(
            smiles=req.smiles,
            num_molecules=req.num_molecules,
            temperature=req.temperature,
            noise=req.noise,
            scoring=req.scoring,
            unique=req.unique,
            filter_substructure=req.filter_substructure,
        )
    except BioNeMoDisabledError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except BioNeMoAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    get_repository().record_audit(
        event_type="bionemo_genmol_completed",
        actor=(user.email or user.user_id) if user else "system",
        detail={
            "scoring": out["scoring"],
            "molecule_count": out["molecule_count"],
        },
    )
    return out


# ---------------------------------------------------------------------------
# Compound reference data: identity, computed properties, and 3D conformers.
# ---------------------------------------------------------------------------


@router.get("/compounds/resolve", tags=["Compound Reference"])
def resolve_compound_record(
    query: Annotated[str, Query(min_length=1, description="Compound name, synonym, or id.")],
    include_conformer: Annotated[bool, Query()] = True,
) -> dict[str, Any]:
    """Resolve one compound to its identity, computed properties, and 3D conformer."""
    if not get_settings().COMPOUND_LOOKUP_ENABLED:
        raise HTTPException(status_code=503, detail="Compound reference lookup is disabled.")
    try:
        # Always resolve the conformer (it is cached) so conformer_available is
        # truthful; include_conformer only decides whether the SDF block itself
        # rides along, since callers that just render properties do not want it.
        record = get_compound(query, include_conformer=True)
    except CompoundNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except CompoundServiceError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return record.to_dict(include_conformer=include_conformer)


@router.get("/compounds/search", tags=["Compound Reference"])
def search_compound_records(
    query: Annotated[str, Query(min_length=1)],
    limit: Annotated[int, Query(ge=1, le=25)] = 10,
) -> dict[str, Any]:
    """Return lightweight compound matches for a picker."""
    if not get_settings().COMPOUND_LOOKUP_ENABLED:
        raise HTTPException(status_code=503, detail="Compound reference lookup is disabled.")
    try:
        matches = search_compounds(query, limit=limit)
    except CompoundServiceError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"count": len(matches), "matches": matches}


@router.get(
    "/compounds/{compound_id}/conformer",
    tags=["Compound Reference"],
    response_class=PlainTextResponse,
)
def get_compound_conformer(compound_id: int) -> str:
    """Return a compound's precomputed 3D conformer as an SDF block for 3Dmol.js."""
    if not get_settings().COMPOUND_LOOKUP_ENABLED:
        raise HTTPException(status_code=503, detail="Compound reference lookup is disabled.")
    try:
        sdf, note = get_conformer_sdf(compound_id)
    except CompoundServiceError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    if sdf is None:
        raise HTTPException(status_code=404, detail=note or "No 3D conformer available.")
    return sdf


@router.get("/evaluation/data-sources", tags=["Evaluation & Audit"])
def list_data_sources() -> dict[str, Any]:
    """Provenance for every external dataset and service the platform draws on."""
    return {
        "count": len(DATA_SOURCES),
        "sources": DATA_SOURCES,
    }


# ----------------------------------------------------------------------
# Researcher Group Chat (Ably Realtime + Dual Persistence)
# ----------------------------------------------------------------------


def _resolve_chat_actor(
    *,
    user: AuthenticatedUser | None,
    fallback_id: str | None = None,
    fallback_name: str | None = None,
    fallback_role: str | None = None,
    fallback_org: str | None = None,
) -> dict[str, Any]:
    if user is not None:
        return {
            "sender_id": user.user_id,
            "sender_name": user.full_name or user.email or "Verified Researcher",
            "sender_role": (fallback_role or "").strip() or user.role or "researcher",
            "sender_org": (fallback_org or "").strip() or user.organization,
            "verified_auth": True,
        }
    clean_id = (fallback_id or "").strip() or f"researcher-{uuid.uuid4().hex[:8]}"
    clean_name = (fallback_name or "").strip() or "Researcher"
    return {
        "sender_id": clean_id[:128],
        "sender_name": clean_name[:80],
        "sender_role": ((fallback_role or "").strip() or "researcher")[:60],
        "sender_org": ((fallback_org or "").strip() or None),
        "verified_auth": False,
    }


@router.get("/assistant/status", tags=["OPaS AI"])
def opas_ai_status() -> dict[str, Any]:
    """Report whether OPaS AI is configured, and the languages it answers in."""
    return assistant_status()


@router.post("/assistant/ask", tags=["OPaS AI"])
async def opas_ai_ask(body: AssistantAskRequest) -> dict[str, Any]:
    """Answer a question about the researcher's current run, in the site's language."""
    try:
        reply = await answer_question(
            question=body.question,
            context=body.context,
            language=body.language,
            history=[turn.model_dump() for turn in body.history],
        )
    except AssistantUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"answer": reply.answer, "model": reply.model, "language": reply.language}


@router.get("/chat/status", tags=["Researcher Chat"])
def chat_status() -> dict[str, Any]:
    """Return Ably Realtime readiness and channel configuration."""
    return get_ably_status()


@router.post("/chat/token", tags=["Researcher Chat"])
async def mint_ably_chat_token(
    body: Annotated[AblyTokenRequestBody | None, Body()] = None,
    user: Annotated[AuthenticatedUser | None, Depends(get_optional_user)] = None,
) -> dict[str, Any]:
    """Sign a scoped Ably TokenRequest so researchers connect over WebSockets without exposing ABLY_API_KEY."""
    client_id = (
        user.user_id
        if user is not None
        else ((body.client_id if body else None) or f"researcher-{uuid.uuid4().hex[:8]}")
    )
    try:
        return await create_ably_token_request(client_id=client_id)
    except AblyDisabledError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except AblyServiceError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/chat/rooms", tags=["Researcher Chat"])
def list_chat_rooms(
    _: Annotated[AuthenticatedUser | None, Depends(get_optional_user)] = None,
) -> dict[str, Any]:
    """List researcher group chat channels with Ably channel names and recent activity."""
    rooms = get_repository().list_chat_rooms()
    for room in rooms:
        room["ably_channel"] = channel_name_for_room(room["id"])
    return {"rooms": rooms, "ably_enabled": get_settings().is_ably_configured}


@router.post("/chat/rooms", tags=["Researcher Chat"])
async def create_chat_room(
    req: ChatRoomCreateRequest,
    user: Annotated[AuthenticatedUser | None, Depends(get_optional_user)] = None,
) -> dict[str, Any]:
    """Create a new researcher discussion channel and notify connected clients."""
    try:
        room_id = normalize_room_id(req.room_id or req.name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    actor = _resolve_chat_actor(
        user=user,
        fallback_name=req.created_by,
    )
    room = get_repository().create_chat_room(
        room_id=room_id,
        name=req.name.strip(),
        topic=req.topic.strip(),
        description=req.description.strip(),
        created_by=actor["sender_name"],
    )
    room["ably_channel"] = channel_name_for_room(room["id"])
    room.setdefault("message_count", 0)
    await publish_chat_event(room_id=None, event_name="room_created", data=room, lobby=True)
    return room


@router.get("/chat/rooms/{room_id}/messages", tags=["Researcher Chat"])
def get_chat_room_messages(
    room_id: str,
    limit: int = Query(default=80, ge=1, le=200),
    _: Annotated[AuthenticatedUser | None, Depends(get_optional_user)] = None,
) -> dict[str, Any]:
    """Fetch chronological persisted message history for a researcher group chat room."""
    try:
        clean_room = normalize_room_id(room_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    repo = get_repository()
    room = repo.get_chat_room(clean_room)
    if room is None:
        raise HTTPException(status_code=404, detail=f"Chat room '{clean_room}' not found.")

    messages = repo.list_chat_messages(clean_room, limit=limit)
    return {
        "room": {**room, "ably_channel": channel_name_for_room(clean_room)},
        "count": len(messages),
        "messages": messages,
    }


@router.post("/chat/rooms/{room_id}/messages", tags=["Researcher Chat"])
async def post_chat_message(
    room_id: str,
    req: ChatMessageCreateRequest,
    user: Annotated[AuthenticatedUser | None, Depends(get_optional_user)] = None,
) -> dict[str, Any]:
    """Persist a group chat message and broadcast it immediately over Ably."""
    try:
        clean_room = normalize_room_id(room_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    repo = get_repository()
    room = repo.get_chat_room(clean_room)
    if room is None:
        raise HTTPException(status_code=404, detail=f"Chat room '{clean_room}' not found.")

    content = req.content.strip()
    if not content:
        raise HTTPException(status_code=400, detail="Message content cannot be empty.")

    actor = _resolve_chat_actor(
        user=user,
        fallback_id=req.sender_id,
        fallback_name=req.sender_name,
        fallback_role=req.sender_role,
        fallback_org=req.sender_org,
    )
    saved = repo.save_chat_message(
        room_id=clean_room,
        sender_id=actor["sender_id"],
        sender_name=actor["sender_name"],
        sender_role=actor["sender_role"],
        sender_org=actor["sender_org"],
        verified_auth=actor["verified_auth"],
        content=content,
        message_type=req.message_type,
        attachment=req.attachment.model_dump() if req.attachment is not None else None,
        reply_to_id=req.reply_to_id,
    )
    realtime_published = await publish_chat_event(
        room_id=clean_room,
        event_name="message",
        data=saved,
    )
    return {
        "message": saved,
        "ably_channel": channel_name_for_room(clean_room),
        "realtime_published": realtime_published,
    }


@router.post("/chat/rooms/{room_id}/messages/{message_id}/reactions", tags=["Researcher Chat"])
async def toggle_chat_message_reaction(
    room_id: str,
    message_id: str,
    req: ChatReactionRequest,
    user: Annotated[AuthenticatedUser | None, Depends(get_optional_user)] = None,
) -> dict[str, Any]:
    """Toggle a peer-review reaction on a message and broadcast the update over Ably."""
    try:
        clean_room = normalize_room_id(room_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    actor_id = user.user_id if user is not None else ((req.actor_id or "").strip() or "researcher-anon")
    updated = get_repository().toggle_chat_reaction(
        room_id=clean_room,
        message_id=message_id,
        reaction=req.reaction,
        actor_id=actor_id[:128],
    )
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Message '{message_id}' not found in '{clean_room}'.")

    realtime_published = await publish_chat_event(
        room_id=clean_room,
        event_name="reaction",
        data={"id": updated["id"], "room_id": clean_room, "reactions": updated["reactions"]},
    )
    return {
        "message": updated,
        "realtime_published": realtime_published,
    }


# ---------------------------------------------------------------------------
# New pathogen identification: match against documented reference pathogens
# ---------------------------------------------------------------------------


@router.get("/pathogens/reference", tags=["Pathogen Identification"])
def list_pathogen_reference(include_tropism: bool = Query(default=False)) -> Any:
    """The documented pathogens a new description is matched against.

    Also returns the allowed values per trait and the weight each carries, so
    the input form and the scoring stay in step with the catalogue.
    """
    try:
        entries = list_reference_pathogens()
    except (FileNotFoundError, ValueError) as exc:
        logger.exception("Pathogen reference catalogue unavailable")
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    if not include_tropism:
        entries = [{k: v for k, v in e.items() if k != "organ_tropism"} for e in entries]

    return {
        "count": len(entries),
        "pathogens": entries,
        "trait_vocabulary": trait_vocabulary(),
        "trait_weights": TRAIT_WEIGHTS,
        "organ_vocabulary": organ_vocabulary(),
        "simulatable_organs": simulatable_organs(),
        "provenance": (
            "Curated literature consensus values, not measurements produced by "
            "this system. Each entry names its source."
        ),
    }


@router.get("/pathogens/history", tags=["Pathogen Identification"])
def list_pathogen_identification_history(
    limit: int = Query(default=20, ge=1, le=100),
) -> dict[str, Any]:
    """Return persisted pathogen identification runs (newest first)."""
    runs = get_repository().list_pathogen_identifications(limit=limit)
    return {"count": len(runs), "runs": runs}


@router.post("/pathogens/identify", tags=["Pathogen Identification"])
def identify_new_pathogen(
    payload: NewPathogenRequest,
    user: Annotated[AuthenticatedUser | None, Depends(get_optional_user)] = None,
) -> Any:
    """Match a newly described pathogen and predict the organs it may target.

    The closest documented pathogens are ranked by trait agreement tempered by
    how much the researcher was able to specify, and the organ-targeting and
    damage profiles of the top matches are carried across as a starting
    hypothesis for the new pathogen.
    """
    observed = payload.model_dump(exclude={"name", "top_n"}, exclude_none=True)
    try:
        result = match_pathogen(observed, top_n=payload.top_n)
    except (FileNotFoundError, ValueError) as exc:
        logger.exception("Pathogen matching failed")
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    result["query_name"] = payload.name
    result["disclaimer"] = (
        "Organ targets are inferred from documented pathogens with similar "
        "characteristics. They are a research hypothesis to direct further work, "
        "not a diagnosis or a measurement of this pathogen."
    )

    saved_input = payload.model_dump(exclude={"top_n"}, exclude_none=True)
    top_match = (result.get("matches") or [{}])[0]
    actor = (user.email or user.user_id) if user else "researcher"

    try:
        audit_id = get_repository().record_audit(
            event_type="pathogen_identification_run",
            actor=actor,
            detail={
                "query_name": payload.name,
                "traits_supplied": result.get("traits_supplied", []),
                "status": result.get("status"),
                "top_match": top_match.get("name"),
                "top_confidence": top_match.get("confidence"),
                "trait_coverage": result.get("trait_coverage"),
                "saved_input": saved_input,
                "saved_result": result,
            },
        )
        result["identification_id"] = audit_id
    except Exception:  # noqa: BLE001 - the audit trail must never break the answer
        logger.warning("Could not record the pathogen identification audit entry", exc_info=True)

    return result


@router.get("/simulation/conditions", tags=["Simulation Lab"])
def get_simulation_conditions() -> Any:
    """The host, comorbidity, environment and treatment conditions a run can carry.

    Each condition states what it does to the model and why, with the
    literature its direction comes from, so a scenario can be read rather
    than taken on trust.
    """
    return {
        "categories": list_conditions(),
        "pathogens": list_pathogen_profiles(),
        "disclaimer": MODELLING_DISCLAIMER,
    }


@router.post("/simulation/compare", tags=["Simulation Lab"])
def compare_simulation_scenarios(
    payload: ScenarioCompareRequest,
    user: Annotated[AuthenticatedUser | None, Depends(get_optional_user)] = None,
) -> Any:
    """Run one pathogen under several conditions and report how the course differs.

    The same pathogen is solved once per scenario against a baseline host, so
    the comparison isolates the conditions: anything that differs between two
    scenarios is the conditions, not the pathogen or the parameters.
    """
    try:
        result = compare_scenarios(
            pathogen_profile=payload.pathogen_profile,
            scenarios=[s.model_dump() for s in payload.scenarios],
            horizon_hours=payload.horizon_hours,
            antibody_escape=payload.antibody_escape,
            viability_factor=payload.viability_factor,
        )
    except (RuntimeError, ValueError) as exc:
        logger.exception("Scenario comparison failed")
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    if result.get("status") != "ok":
        return result

    actor = (user.email or user.user_id) if user else "researcher"
    try:
        get_repository().record_audit(
            event_type="scenario_comparison_run",
            actor=actor,
            detail={
                "pathogen_profile": payload.pathogen_profile,
                "scenario_count": len(result.get("scenarios", [])),
                "condition_sets": [s.get("condition_ids") for s in result.get("scenarios", [])],
                "dominant_organs": [s.get("dominant_organ") for s in result.get("scenarios", [])],
            },
        )
    except Exception:  # noqa: BLE001 - the audit trail must never break the answer
        logger.warning("Could not record scenario comparison audit entry", exc_info=True)

    return result
