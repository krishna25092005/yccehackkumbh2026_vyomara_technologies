"""Loading the curated reference catalogue of documented pathogens.

The catalogue holds literature consensus values, not anything this system
measured, so every entry carries the source it was taken from and the UI is
expected to say so. Nothing here is derived from the temporal holdout, so it
imposes no leakage constraint on the escape models.
"""

from __future__ import annotations

import json
from functools import lru_cache
from typing import Any, Final

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)

CATALOG_FILENAME: Final = "pathogen_reference_catalog.json"

#: How much each trait contributes to the similarity score.
#:
#: Entry receptor leads because it is the single strongest determinant of which
#: cells a pathogen can enter, and therefore of the organ profile this feature
#: goes on to transfer. Genome type and family follow, since they constrain
#: replication strategy. The epidemiological numbers are weighted lightly: they
#: vary by strain, setting and era far more than the molecular traits do.
TRAIT_WEIGHTS: Final[dict[str, float]] = {
    "primary_receptor": 0.20,
    "genome_type": 0.14,
    "family": 0.12,
    "entry_route": 0.12,
    "transmission_mode": 0.08,
    "envelope": 0.07,
    "replication_site": 0.07,
    "host_reservoir": 0.06,
    "genome_length_kb": 0.06,
    "r0": 0.04,
    "incubation_days": 0.03,
    "case_fatality_pct": 0.03,
}

#: Tolerance for each numeric trait, as a natural-log ratio. A value of 0.7
#: means roughly a two-fold difference costs about 63% of that trait's credit.
NUMERIC_SCALES: Final[dict[str, float]] = {
    "genome_length_kb": 0.70,
    "r0": 0.80,
    "incubation_days": 0.90,
    "case_fatality_pct": 1.20,
}

NUMERIC_TRAITS: Final[frozenset[str]] = frozenset(NUMERIC_SCALES)
CATEGORICAL_TRAITS: Final[frozenset[str]] = frozenset(TRAIT_WEIGHTS) - NUMERIC_TRAITS


@lru_cache(maxsize=1)
def get_catalog() -> dict[str, Any]:
    """Read the catalogue from disk once per process."""
    settings = get_settings()
    path = settings.DATA_CURATED_DIR / CATALOG_FILENAME
    if not path.exists():
        raise FileNotFoundError(
            f"Pathogen reference catalogue not found at {path}. "
            "It ships with the repository under data/curated/."
        )
    with path.open(encoding="utf-8") as handle:
        catalog = json.load(handle)

    pathogens = catalog.get("pathogens") or []
    if not pathogens:
        raise ValueError(f"Pathogen reference catalogue at {path} contains no entries.")

    logger.info("Loaded %d reference pathogens from %s", len(pathogens), path.name)
    return catalog


def list_reference_pathogens() -> list[dict[str, Any]]:
    """Every documented pathogen available for matching."""
    return list(get_catalog()["pathogens"])


def organ_vocabulary() -> dict[str, str]:
    return dict(get_catalog().get("organ_vocabulary", {}))


def simulatable_organs() -> list[str]:
    """Organs the ODE simulator can carry forward; the rest are report-only."""
    return list(get_catalog().get("simulatable_organs", []))


def trait_vocabulary() -> dict[str, list[str]]:
    """Allowed values per categorical trait, for building the input form."""
    return {k: list(v) for k, v in get_catalog().get("trait_vocabulary", {}).items()}
