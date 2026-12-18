"""Matching a described pathogen against the documented reference catalogue.

The researcher fills in whatever characteristics they have. Only the traits
they actually supplied are scored, and the result reports how much of the
trait space that covered, so a confident-looking match built on two fields is
visibly distinguishable from one built on ten.
"""

from __future__ import annotations

import math
from typing import Any, Final

from app.pathogens.catalog import (
    CATEGORICAL_TRAITS,
    NUMERIC_SCALES,
    NUMERIC_TRAITS,
    TRAIT_WEIGHTS,
    list_reference_pathogens,
    organ_vocabulary,
    simulatable_organs,
)

#: How many reference pathogens contribute to the blended organ prediction.
TOP_K_FOR_ORGANS: Final = 3

#: Below this, the catalogue has nothing close enough to transfer an organ
#: profile from, and the response says so rather than predicting anyway.
MIN_CONFIDENCE_FOR_PREDICTION: Final = 0.35

SEVERITY_RANK: Final[dict[str, int]] = {"mild": 1, "moderate": 2, "severe": 3, "high": 3}


def _categorical_similarity(trait: str, given: str, reference: dict[str, Any]) -> float:
    """1.0 for an exact match, with partial credit where it is warranted."""
    given_norm = str(given).strip().lower()
    if not given_norm:
        return 0.0

    if trait == "primary_receptor":
        # A receptor named anywhere in the reference's entry machinery still
        # tells us a great deal, but the primary one is the stronger signal.
        if given_norm == str(reference.get("primary_receptor", "")).lower():
            return 1.0
        accessory = [str(r).lower() for r in reference.get("accessory_receptors") or []]
        return 0.6 if given_norm in accessory else 0.0

    if trait == "genome_type":
        ref = str(reference.get("genome_type", "")).lower()
        if given_norm == ref:
            return 1.0
        # Same nucleic acid, different sense or strandedness: related but not
        # the same replication strategy.
        given_na = "rna" if "rna" in given_norm else "dna"
        ref_na = "rna" if "rna" in ref else "dna"
        if given_na != ref_na:
            return 0.0
        return 0.5 if ("rt" in given_norm) == ("rt" in ref) else 0.25

    return 1.0 if given_norm == str(reference.get(trait, "")).lower() else 0.0


def _numeric_similarity(trait: str, given: float, reference: dict[str, Any]) -> float | None:
    """Log-ratio closeness, because these traits span orders of magnitude."""
    ref_value = reference.get(trait)
    if not isinstance(ref_value, (int, float)):
        return None
    # Guard the log: case fatality and R0 can legitimately be reported as ~0.
    floor = 1e-3
    a = max(float(given), floor)
    b = max(float(ref_value), floor)
    scale = NUMERIC_SCALES[trait]
    return math.exp(-abs(math.log(a / b)) / scale)


def _score_against(
    observed: dict[str, Any],
    reference: dict[str, Any],
) -> tuple[float, float, list[dict[str, Any]], list[dict[str, Any]]]:
    """Return (similarity, covered_weight, agreements, differences)."""
    total_weight = 0.0
    weighted_score = 0.0
    agreements: list[dict[str, Any]] = []
    differences: list[dict[str, Any]] = []

    for trait, weight in TRAIT_WEIGHTS.items():
        given = observed.get(trait)
        if given is None or (isinstance(given, str) and not given.strip()):
            continue

        if trait in NUMERIC_TRAITS:
            sim = _numeric_similarity(trait, float(given), reference)
        elif trait in CATEGORICAL_TRAITS:
            sim = _categorical_similarity(trait, str(given), reference)
        else:  # pragma: no cover - TRAIT_WEIGHTS is partitioned by the two sets
            sim = None

        if sim is None:
            # The reference does not record this trait, so it can neither
            # agree nor disagree; leaving it out of the denominator keeps a
            # sparse reference entry from being unfairly penalised.
            continue

        total_weight += weight
        weighted_score += weight * sim

        entry = {
            "trait": trait,
            "observed": given,
            "reference": reference.get(trait),
            "agreement": round(sim, 4),
        }
        (agreements if sim >= 0.5 else differences).append(entry)

    if total_weight == 0.0:
        return 0.0, 0.0, [], []

    return weighted_score / total_weight, total_weight, agreements, differences


def _confidence(similarity: float, coverage: float) -> float:
    """Temper the match by how much was actually specified.

    A perfect agreement across two light traits is not the same finding as a
    strong agreement across ten, and reporting both as "100%" would be the
    kind of overstatement this project exists to avoid. The square root keeps
    the penalty firm without collapsing a genuinely good partial match.
    """
    return similarity * math.sqrt(max(coverage, 0.0))


def _blend_organ_profiles(
    ranked: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Carry the matched pathogens' documented organ profiles across.

    The top matches are blended by confidence rather than copied from the
    single best one: where the catalogue's nearest neighbours agree, the
    prediction is firmer, and where they disagree that shows up as a lower
    value with several named contributors.
    """
    contributors = [m for m in ranked[:TOP_K_FOR_ORGANS] if m["confidence"] > 0]
    if not contributors:
        return []

    vocabulary = organ_vocabulary()
    simulatable = set(simulatable_organs())
    total_weight = sum(m["confidence"] for m in contributors)

    organs: dict[str, dict[str, Any]] = {}
    for match in contributors:
        weight = match["confidence"] / total_weight
        for organ, profile in (match["organ_tropism"] or {}).items():
            slot = organs.setdefault(
                organ,
                {
                    "organ": organ,
                    "label": vocabulary.get(organ, organ),
                    "predicted_tropism": 0.0,
                    "supporting_weight": 0.0,
                    "severity": "mild",
                    "damage_mechanisms": [],
                    "simulatable": organ in simulatable,
                },
            )
            tropism = float(profile.get("tropism") or 0.0)
            slot["predicted_tropism"] += weight * tropism
            slot["supporting_weight"] += weight
            severity = str(profile.get("severity") or "mild")
            if SEVERITY_RANK.get(severity, 0) > SEVERITY_RANK.get(slot["severity"], 0):
                slot["severity"] = severity
            damage = profile.get("damage")
            if damage:
                slot["damage_mechanisms"].append(
                    {"pathogen": match["name"], "mechanism": damage}
                )

    results = []
    for slot in organs.values():
        # A pathogen that never mentions an organ is evidence of absence, not
        # missing data, so the weight it contributed stays in the denominator.
        slot["predicted_tropism"] = round(slot["predicted_tropism"], 4)
        slot["agreement_across_matches"] = round(slot.pop("supporting_weight"), 4)
        results.append(slot)

    results.sort(key=lambda r: r["predicted_tropism"], reverse=True)
    return results


def match_pathogen(observed: dict[str, Any], top_n: int = 5) -> dict[str, Any]:
    """Compare a described pathogen with every documented reference entry."""
    supplied = {
        trait: observed.get(trait)
        for trait in TRAIT_WEIGHTS
        if observed.get(trait) is not None
        and not (isinstance(observed.get(trait), str) and not str(observed[trait]).strip())
    }

    if not supplied:
        return {
            "status": "insufficient_input",
            "message": (
                "No comparable characteristics were provided. Enter at least the "
                "entry receptor, genome type or transmission route to run a match."
            ),
            "traits_supplied": [],
            "trait_coverage": 0.0,
            "matches": [],
            "organ_prediction": [],
        }

    references = list_reference_pathogens()
    ranked: list[dict[str, Any]] = []

    for reference in references:
        similarity, covered, agreements, differences = _score_against(supplied, reference)
        if covered == 0.0:
            continue
        coverage = covered / sum(TRAIT_WEIGHTS.values())
        ranked.append(
            {
                "id": reference["id"],
                "name": reference["name"],
                "family": reference.get("family"),
                "similarity": round(similarity, 4),
                "trait_coverage": round(coverage, 4),
                "confidence": round(_confidence(similarity, coverage), 4),
                "matching_traits": agreements,
                "differing_traits": differences,
                "organ_tropism": reference.get("organ_tropism") or {},
                "source": reference.get("source"),
            }
        )

    ranked.sort(key=lambda m: m["confidence"], reverse=True)

    coverage = sum(TRAIT_WEIGHTS[t] for t in supplied) / sum(TRAIT_WEIGHTS.values())
    best = ranked[0] if ranked else None

    if best is None or best["confidence"] < MIN_CONFIDENCE_FOR_PREDICTION:
        return {
            "status": "no_confident_match",
            "message": (
                "No documented pathogen in the reference catalogue is close enough "
                "to transfer an organ-targeting profile from. The ranked matches "
                "below are shown for inspection, not as a prediction."
                if best
                else "No reference pathogen could be scored against the traits provided."
            ),
            "traits_supplied": sorted(supplied),
            "trait_coverage": round(coverage, 4),
            "matches": [_public(m) for m in ranked[:top_n]],
            "organ_prediction": [],
        }

    return {
        "status": "ok",
        "message": (
            f"Closest documented match: {best['name']} "
            f"({best['confidence'] * 100:.0f}% confidence). Organ targets below are "
            f"carried from the documented profiles of the top matches, weighted by "
            f"confidence; they are a starting hypothesis, not a measurement of this "
            f"pathogen."
        ),
        "traits_supplied": sorted(supplied),
        "trait_coverage": round(coverage, 4),
        "matches": [_public(m) for m in ranked[:top_n]],
        "organ_prediction": _blend_organ_profiles(ranked),
        "prediction_basis": [
            {"id": m["id"], "name": m["name"], "confidence": m["confidence"]}
            for m in ranked[:TOP_K_FOR_ORGANS]
            if m["confidence"] > 0
        ],
    }


def _public(match: dict[str, Any]) -> dict[str, Any]:
    """Drop the full tropism table from the ranked list; it rides on the prediction."""
    return {k: v for k, v in match.items() if k != "organ_tropism"}
