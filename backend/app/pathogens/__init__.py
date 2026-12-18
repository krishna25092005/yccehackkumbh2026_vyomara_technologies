"""Matching a newly described pathogen against previously documented ones."""

from app.pathogens.catalog import (
    TRAIT_WEIGHTS,
    get_catalog,
    list_reference_pathogens,
)
from app.pathogens.similarity import match_pathogen

__all__ = [
    "TRAIT_WEIGHTS",
    "get_catalog",
    "list_reference_pathogens",
    "match_pathogen",
]
