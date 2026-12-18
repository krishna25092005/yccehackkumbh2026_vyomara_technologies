"""NVIDIA BioNeMo Health NIM client for DiffDock docking and GenMol molecule generation."""

from __future__ import annotations

from typing import Any, Literal

import httpx

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger("app.bionemo.nim_client")

# Curated small-molecule probe presets. "lookup" resolves a real 3D conformer via
# app.compounds; "smiles" is the offline fallback when that lookup is unavailable.
CURATED_LIGAND_PRESETS: dict[str, dict[str, str]] = {
    "nirmatrelvir": {
        "name": "Nirmatrelvir (Paxlovid Mpro inhibitor probe)",
        "lookup": "Nirmatrelvir",
        "smiles": "O=C1NCC[C@H]1C[C@H](NC([C@H]2N(C[C@H]3[C@@H]2C3(C)C)C([C@@H](NC(C(F)(F)F)=O)C(C)(C)C)=O)=O)C#N",
    },
    "camostat": {
        "name": "Camostat (TMPRSS2 host protease inhibitor probe)",
        "lookup": "Camostat",
        "smiles": "CN(C)C(=O)COC(=O)CC1=CC=C(C=C1)OC(=O)C2=CC=C(C=C2)N=C(N)N",
    },
    "aspirin_control": {
        "name": "Aspirin (baseline negative small-molecule probe)",
        "lookup": "Aspirin",
        "smiles": "CC(=O)OC1=CC=CC=C1C(=O)O",
    },
}

DEFAULT_CHAIN_BY_PDB: dict[str, str] = {
    "6M0J": "E",
    "6VXX": "A",
}


class BioNeMoError(RuntimeError):
    """Base exception for NVIDIA BioNeMo NIM calls."""


class BioNeMoDisabledError(BioNeMoError):
    """Raised when BioNeMo enhancement is disabled or uncredentialed."""


class BioNeMoAPIError(BioNeMoError):
    """Raised when the upstream NVIDIA NIM API returns an error or invalid response."""


def _nim_headers(api_key: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }


def _post_nim(endpoint_path: str, payload: dict[str, Any]) -> dict[str, Any]:
    """Execute a synchronous POST request against NVIDIA NIM Health API."""
    settings = get_settings()
    base = settings.NVIDIA_NIM_HEALTH_BASE_URL.rstrip("/")
    url = f"{base}/{endpoint_path.lstrip('/')}"
    try:
        with httpx.Client(timeout=float(settings.BIONEMO_TIMEOUT_SECONDS)) as client:
            resp = client.post(url, headers=_nim_headers(settings.NVIDIA_API_KEY), json=payload)
    except httpx.HTTPError as exc:
        raise BioNeMoAPIError(f"BioNeMo NIM network error: {exc}") from exc

    if resp.status_code >= 400:
        detail = resp.text[:400].strip()
        raise BioNeMoAPIError(f"BioNeMo NIM returned HTTP {resp.status_code}: {detail}")

    try:
        data = resp.json()
    except ValueError as exc:
        raise BioNeMoAPIError("BioNeMo NIM returned non-JSON response.") from exc

    if not isinstance(data, dict):
        raise BioNeMoAPIError("Unexpected BioNeMo NIM response structure.")
    return data


def extract_pdb_atom_block(
    pdb_id: str,
    chain_id: str | None = None,
    site_start: int | None = None,
    site_end: int | None = None,
    max_lines: int = 2500,
) -> tuple[str, str, int]:
    """Extract clean PDB ATOM records for a curated structure and optional residue window."""
    clean_id = pdb_id.upper().strip()
    if clean_id not in DEFAULT_CHAIN_BY_PDB:
        raise ValueError("Supported PDB targets for DiffDock are '6M0J' and '6VXX'.")

    target_chain = (chain_id or DEFAULT_CHAIN_BY_PDB[clean_id]).strip().upper()
    settings = get_settings()
    pdb_path = settings.DATA_CURATED_DIR / "structures" / f"{clean_id}.pdb"
    if not pdb_path.exists():
        raise FileNotFoundError(f"Curated PDB structure not found: {pdb_path}")

    atom_lines: list[str] = []
    for line in pdb_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        if not line.startswith("ATOM  ") or len(line) < 26:
            continue
        if line[21].strip().upper() != target_chain:
            continue
        if site_start is not None or site_end is not None:
            try:
                res_seq = int(line[22:26].strip())
            except ValueError:
                continue
            if site_start is not None and res_seq < site_start:
                continue
            if site_end is not None and res_seq > site_end:
                continue
        atom_lines.append(line)
        if len(atom_lines) >= max_lines:
            break

    if not atom_lines:
        raise ValueError(
            f"No ATOM records matched pdb_id={clean_id}, chain={target_chain}, "
            f"sites={site_start}..{site_end}."
        )
    return "\n".join(atom_lines), target_chain, len(atom_lines)


def resolve_ligand_input(
    ligand: str | None = None,
    ligand_preset: str | None = None,
    ligand_file_type: Literal["txt", "sdf", "mol2"] = "txt",
) -> tuple[str, Literal["txt", "sdf", "mol2"], str]:
    """Resolve either an explicit ligand string or a curated preset.

    For a preset we prefer a real precomputed 3D conformer from the compound
    reference service: DiffDock has to generate a conformer itself from bare
    SMILES, so handing it an experimentally-derived 3D structure removes a
    guess from the pipeline. The bundled SMILES stays as the offline fallback,
    so docking still works with no network and no cache.
    """
    if ligand_preset:
        key = ligand_preset.strip().lower()
        preset = CURATED_LIGAND_PRESETS.get(key)
        if preset is None:
            raise ValueError(
                f"Unknown ligand_preset '{ligand_preset}'. Available: {sorted(CURATED_LIGAND_PRESETS)}"
            )

        if get_settings().COMPOUND_LOOKUP_ENABLED:
            try:
                from app.compounds import get_compound

                record = get_compound(preset["lookup"])
                if record.conformer_sdf:
                    return record.conformer_sdf, "sdf", preset["name"]
                logger.info(
                    "No 3D conformer for preset '%s'; falling back to SMILES.", key
                )
            except Exception as exc:  # never block docking on a reference lookup
                logger.warning("Compound reference lookup failed for '%s': %s", key, exc)

        return preset["smiles"], "txt", preset["name"]

    if not ligand or not ligand.strip():
        raise ValueError("Provide either 'ligand' (SMILES/SDF/MOL2 text) or 'ligand_preset'.")
    return ligand.strip(), ligand_file_type, "Custom ligand"


def run_diffdock(
    *,
    protein_pdb: str,
    ligand: str,
    ligand_file_type: Literal["txt", "sdf", "mol2"] = "txt",
    num_poses: int | None = None,
    time_divisions: int = 20,
    steps: int = 18,
    save_trajectory: bool = False,
) -> dict[str, Any]:
    """Run molecular docking via NVIDIA BioNeMo DiffDock NIM."""
    settings = get_settings()
    if not settings.bionemo_docking_enabled:
        raise BioNeMoDisabledError(
            "BioNeMo DiffDock is disabled or missing NVIDIA_API_KEY "
            "(requires ENABLE_BIONEMO_DOCKING=true and NVIDIA_API_KEY)."
        )

    poses_n = max(1, min(num_poses or settings.BIONEMO_MAX_POSES, settings.BIONEMO_MAX_POSES, 100))
    payload = {
        "protein": protein_pdb,
        "ligand": ligand,
        "ligand_file_type": ligand_file_type,
        "num_poses": poses_n,
        "time_divisions": max(1, min(time_divisions, 20)),
        "steps": max(1, min(steps, 18)),
        "save_trajectory": save_trajectory,
    }
    raw = _post_nim("biology/mit/diffdock", payload)

    positions = raw.get("ligand_positions") or []
    confidences = raw.get("position_confidence") or []
    poses: list[dict[str, Any]] = []
    for idx, sdf_text in enumerate(positions):
        conf = float(confidences[idx]) if idx < len(confidences) else None
        poses.append(
            {
                "pose_index": idx + 1,
                "confidence": round(conf, 4) if conf is not None else None,
                "ligand_sdf": str(sdf_text),
            }
        )

    poses.sort(key=lambda p: p["confidence"] if p["confidence"] is not None else float("-inf"), reverse=True)
    for rank, pose in enumerate(poses, start=1):
        pose["rank"] = rank

    return {
        "model": "nvidia/mit/diffdock",
        "status": raw.get("status", "success"),
        "details": raw.get("details", ""),
        "pose_count": len(poses),
        "best_confidence": poses[0]["confidence"] if poses else None,
        "poses": poses,
    }


def dock_target_ligand(
    *,
    pdb_id: str = "6M0J",
    chain_id: str | None = None,
    site_start: int | None = None,
    site_end: int | None = None,
    ligand: str | None = None,
    ligand_preset: str | None = None,
    ligand_file_type: Literal["txt", "sdf", "mol2"] = "txt",
    num_poses: int | None = None,
    time_divisions: int = 20,
    steps: int = 18,
) -> dict[str, Any]:
    """Dock a small molecule against a curated PATHOSCOPE protein target via DiffDock NIM."""
    lig_text, lig_fmt, lig_label = resolve_ligand_input(ligand, ligand_preset, ligand_file_type)
    protein_pdb, resolved_chain, atom_count = extract_pdb_atom_block(
        pdb_id=pdb_id,
        chain_id=chain_id,
        site_start=site_start,
        site_end=site_end,
    )
    result = run_diffdock(
        protein_pdb=protein_pdb,
        ligand=lig_text,
        ligand_file_type=lig_fmt,
        num_poses=num_poses,
        time_divisions=time_divisions,
        steps=steps,
    )
    logger.info(
        "DiffDock completed: pdb=%s chain=%s atoms=%d poses=%d best_conf=%s",
        pdb_id.upper(),
        resolved_chain,
        atom_count,
        result["pose_count"],
        result["best_confidence"],
    )
    return {
        "target": {
            "pdb_id": pdb_id.upper(),
            "chain": resolved_chain,
            "site_start": site_start,
            "site_end": site_end,
            "atom_lines_sent": atom_count,
        },
        "ligand": {
            "label": lig_label,
            "file_type": lig_fmt,
        },
        **result,
    }


def run_genmol_generate(
    *,
    smiles: str,
    num_molecules: int = 10,
    temperature: float = 1.0,
    noise: float = 1.0,
    scoring: Literal["QED", "LogP"] = "QED",
    unique: bool = True,
    filter_substructure: bool = False,
) -> dict[str, Any]:
    """Generate candidate molecules from a SAFE/SMILES prompt via NVIDIA GenMol NIM."""
    settings = get_settings()
    if not settings.bionemo_genmol_enabled:
        raise BioNeMoDisabledError(
            "BioNeMo GenMol is disabled or missing NVIDIA_API_KEY "
            "(set ENABLE_BIONEMO_GENMOL=true and NVIDIA_API_KEY to enable)."
        )

    payload = {
        "smiles": smiles.strip(),
        "num_molecules": max(1, min(num_molecules, 100)),
        "temperature": float(temperature),
        "noise": float(noise),
        "scoring": scoring,
        "unique": unique,
        "filter": filter_substructure,
    }
    raw = _post_nim("biology/nvidia/genmol/generate", payload)
    molecules = raw.get("molecules") or []
    cleaned = [
        {
            "smiles": str(m.get("smiles", "")),
            "score": round(float(m["score"]), 4) if m.get("score") is not None else None,
        }
        for m in molecules
        if isinstance(m, dict) and m.get("smiles")
    ]
    cleaned.sort(key=lambda m: m["score"] if m["score"] is not None else float("-inf"), reverse=True)
    return {
        "model": "nvidia/genmol",
        "status": raw.get("status", "success"),
        "scoring": scoring,
        "molecule_count": len(cleaned),
        "molecules": cleaned,
    }


def get_bionemo_status() -> dict[str, Any]:
    """Return non-secret BioNeMo NIM configuration & capability readiness."""
    settings = get_settings()
    return {
        "available": settings.is_bionemo_available,
        "docking_enabled": settings.bionemo_docking_enabled,
        "genmol_enabled": settings.bionemo_genmol_enabled,
        "health_base_url": settings.NVIDIA_NIM_HEALTH_BASE_URL,
        "timeout_seconds": settings.BIONEMO_TIMEOUT_SECONDS,
        "max_poses": settings.BIONEMO_MAX_POSES,
        "ligand_presets": {k: v["name"] for k, v in CURATED_LIGAND_PRESETS.items()},
        "supported_pdb_targets": sorted(DEFAULT_CHAIN_BY_PDB.keys()),
    }
