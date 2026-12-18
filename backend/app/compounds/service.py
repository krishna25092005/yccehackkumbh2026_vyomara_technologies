"""Small-molecule reference data: identity, computed properties, and 3D conformers.

Upstream provider is the public NCBI PubChem PUG-REST service. The provider is an
implementation detail of this module: the rest of the backend, the API schemas and
the UI speak only in terms of "compound reference data". The provider name is
surfaced in exactly one place for the user, the data-provenance list on the
evaluation page, which is fed by ``DATA_SOURCE``.

Everything is cached to disk on first fetch so a demo can run with no network.
"""

from __future__ import annotations

import json
import re
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Final

import httpx

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger("app.compounds.service")

_BASE_URL: Final = "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound"

#: Human-readable provenance, shown only in the evaluation page's data-source list.
DATA_SOURCE: Final = "NCBI PubChem (PUG-REST), public domain"

#: Properties requested in one call. Note the response renames the SMILES pair:
#: asking for CanonicalSMILES/IsomericSMILES returns "SMILES" (isomeric) and
#: "ConnectivitySMILES" (flat), so parsing keys off the request list would break.
_PROPERTY_REQUEST: Final = (
    "MolecularFormula,MolecularWeight,CanonicalSMILES,IsomericSMILES,InChIKey,"
    "IUPACName,XLogP,TPSA,Charge,HBondDonorCount,HBondAcceptorCount,"
    "RotatableBondCount,HeavyAtomCount"
)

_SAFE_NAME: Final = re.compile(r"[^A-Za-z0-9._-]+")


class CompoundServiceError(RuntimeError):
    """Base error for compound reference lookups."""


class CompoundNotFoundError(CompoundServiceError):
    """Raised when a query matches no compound."""


@dataclass(slots=True)
class CompoundRecord:
    """Identity, computed properties, and optional 3D conformer for one compound."""

    compound_id: int
    name: str
    iupac_name: str | None = None
    molecular_formula: str | None = None
    molecular_weight: float | None = None
    smiles: str | None = None
    connectivity_smiles: str | None = None
    inchi_key: str | None = None
    xlogp: float | None = None
    tpsa: float | None = None
    charge: int | None = None
    hbond_donors: int | None = None
    hbond_acceptors: int | None = None
    rotatable_bonds: int | None = None
    heavy_atoms: int | None = None
    synonyms: list[str] = field(default_factory=list)
    conformer_sdf: str | None = None
    conformer_available: bool = False
    #: Why a 3D conformer is missing, when it is. Large, highly flexible molecules
    #: (macrolides, polymyxins) have no precomputed conformer upstream.
    conformer_note: str | None = None
    source: str = DATA_SOURCE

    def to_dict(self, *, include_conformer: bool = True) -> dict[str, Any]:
        data = asdict(self)
        if not include_conformer:
            data.pop("conformer_sdf", None)
        return data


def _cache_dir() -> Path:
    path = get_settings().ARTIFACTS_DIR / "compounds"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _cache_path(key: str, suffix: str) -> Path:
    return _cache_dir() / f"{_SAFE_NAME.sub('_', key).lower()}{suffix}"


def _timeout() -> float:
    return float(get_settings().COMPOUND_LOOKUP_TIMEOUT_SECONDS)


def _get(path: str, *, as_text: bool = False) -> Any:
    """GET one PUG-REST path, returning parsed JSON or raw text."""
    url = f"{_BASE_URL}/{path.lstrip('/')}"
    try:
        response = httpx.get(url, timeout=_timeout(), follow_redirects=True)
    except httpx.HTTPError as exc:  # network down, DNS, timeout
        raise CompoundServiceError(f"Compound reference lookup failed: {exc}") from exc

    if response.status_code == 404:
        raise CompoundNotFoundError(f"No compound record for '{path}'.")
    if response.status_code >= 400:
        raise CompoundServiceError(
            f"Compound reference lookup returned HTTP {response.status_code}."
        )
    return response.text if as_text else response.json()


def _resolve_cid(query: str) -> int:
    """Resolve a name, synonym, or numeric id to a compound id."""
    cleaned = query.strip()
    if not cleaned:
        raise CompoundNotFoundError("Empty compound query.")
    if cleaned.isdigit():
        return int(cleaned)

    cached = _cache_path(cleaned, ".cid")
    if cached.exists():
        return int(cached.read_text(encoding="utf-8").strip())

    text = _get(f"name/{httpx.URL(cleaned).path}/cids/TXT", as_text=True)
    first = text.strip().splitlines()
    if not first or not first[0].strip().isdigit():
        raise CompoundNotFoundError(f"No compound matches '{query}'.")
    cid = int(first[0].strip())
    cached.write_text(str(cid), encoding="utf-8")
    return cid


def _fetch_properties(cid: int) -> dict[str, Any]:
    payload = _get(f"cid/{cid}/property/{_PROPERTY_REQUEST}/JSON")
    rows = payload.get("PropertyTable", {}).get("Properties", [])
    if not rows:
        raise CompoundNotFoundError(f"No property record for compound {cid}.")
    return rows[0]


def _fetch_synonyms(cid: int, limit: int = 8) -> list[str]:
    try:
        payload = _get(f"cid/{cid}/synonyms/JSON")
    except CompoundServiceError:
        return []
    rows = payload.get("InformationList", {}).get("Information", [])
    if not rows:
        return []
    return [str(s) for s in rows[0].get("Synonym", [])[:limit]]


def _as_float(value: Any) -> float | None:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _as_int(value: Any) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def get_conformer_sdf(cid: int) -> tuple[str | None, str | None]:
    """Return ``(sdf, note)`` for a compound's precomputed 3D conformer.

    ``sdf`` is None when the provider has no 3D record, which happens for large or
    highly flexible molecules; ``note`` then explains it. Cached on first fetch.
    """
    cached = _cache_path(f"cid_{cid}", ".sdf")
    if cached.exists():
        text = cached.read_text(encoding="utf-8")
        return (text, None) if text.strip() else (None, "No 3D conformer available.")

    try:
        sdf = _get(f"cid/{cid}/SDF?record_type=3d", as_text=True)
    except CompoundNotFoundError:
        cached.write_text("", encoding="utf-8")
        return None, (
            "No precomputed 3D conformer for this molecule. Large, highly flexible "
            "structures are excluded upstream; a 2D record is still available."
        )
    cached.write_text(sdf, encoding="utf-8")
    return sdf, None


def get_compound(query: str, *, include_conformer: bool = True) -> CompoundRecord:
    """Resolve a compound by name, synonym, or id, with properties and 3D conformer."""
    cid = _resolve_cid(query)

    cached = _cache_path(f"cid_{cid}", ".json")
    if cached.exists():
        record = CompoundRecord(**json.loads(cached.read_text(encoding="utf-8")))
    else:
        props = _fetch_properties(cid)
        record = CompoundRecord(
            compound_id=cid,
            name=str(props.get("IUPACName") or query).strip(),
            iupac_name=props.get("IUPACName"),
            molecular_formula=props.get("MolecularFormula"),
            molecular_weight=_as_float(props.get("MolecularWeight")),
            smiles=props.get("SMILES"),
            connectivity_smiles=props.get("ConnectivitySMILES"),
            inchi_key=props.get("InChIKey"),
            xlogp=_as_float(props.get("XLogP")),
            tpsa=_as_float(props.get("TPSA")),
            charge=_as_int(props.get("Charge")),
            hbond_donors=_as_int(props.get("HBondDonorCount")),
            hbond_acceptors=_as_int(props.get("HBondAcceptorCount")),
            rotatable_bonds=_as_int(props.get("RotatableBondCount")),
            heavy_atoms=_as_int(props.get("HeavyAtomCount")),
            synonyms=_fetch_synonyms(cid),
        )
        if record.synonyms:
            # Prefer a short common name over the full IUPAC string for display.
            record.name = record.synonyms[0]
        cached.write_text(
            json.dumps(record.to_dict(include_conformer=False)), encoding="utf-8"
        )

    if include_conformer:
        sdf, note = get_conformer_sdf(cid)
        record.conformer_sdf = sdf
        record.conformer_available = sdf is not None
        record.conformer_note = note

    return record


def search_compounds(query: str, limit: int = 10) -> list[dict[str, Any]]:
    """Return lightweight matches (id, name, formula, weight) for an autocomplete."""
    cleaned = query.strip()
    if not cleaned:
        return []
    try:
        text = _get(f"name/{httpx.URL(cleaned).path}/cids/TXT", as_text=True)
    except CompoundNotFoundError:
        return []

    cids = [int(line) for line in text.split() if line.strip().isdigit()][:limit]
    if not cids:
        return []

    joined = ",".join(str(c) for c in cids)
    payload = _get(f"cid/{joined}/property/MolecularFormula,MolecularWeight,InChIKey/JSON")
    rows = payload.get("PropertyTable", {}).get("Properties", [])
    return [
        {
            "compound_id": row.get("CID"),
            "molecular_formula": row.get("MolecularFormula"),
            "molecular_weight": _as_float(row.get("MolecularWeight")),
            "inchi_key": row.get("InChIKey"),
        }
        for row in rows
    ]
