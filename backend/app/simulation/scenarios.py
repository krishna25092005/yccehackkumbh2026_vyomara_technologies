"""Running one pathogen across several host and environmental conditions.

`ode_simulator` answers "what does this pathogen do". This module answers the
question the simulator alone cannot: "and how does that change if the host or
the setting changes" - by running the same pathogen under several named
condition sets and reporting the differences between them rather than a
single curve.

Comparison is always against an explicit baseline scenario (healthy adult,
no comorbidity, temperate indoor, untreated), so every delta has a stated
reference rather than being relative to whichever scenario came first.
"""

from __future__ import annotations

from dataclasses import replace
from typing import Any, Final

from app.simulation.conditions import (
    MODELLING_DISCLAIMER,
    Condition,
    baseline_condition_ids,
    combine_conditions,
    resolve_conditions,
)
from app.simulation.ode_simulator import SimulationParams, _solve_coupled_system
from app.tropism.receptor_mapper import (
    ORGANS_ORDER,
    PATHOGEN_RECEPTOR_WEIGHTS,
    PROFILE_TO_CATALOG_ID,
    compute_organ_tropism_map,
)

MAX_SCENARIOS: Final = 6

# Bounds that keep a stacked set of conditions inside the range the ODE was
# written for. Without these a host with several compounding conditions can
# push a rate far enough to make the solver's output meaningless rather than
# merely severe.
PARAM_BOUNDS: Final[dict[str, tuple[float, float]]] = {
    "receptor_affinity": (0.05, 5.0),
    "furin_cleavage_factor": (0.05, 5.0),
    "neutralization_rate": (0.0, 5.0),
    "antibody_escape": (0.0, 0.95),
    "viability_factor": (0.0, 1.2),
    "base_replication_rate": (0.05, 3.0),
    "base_infection_rate": (0.01, 2.0),
    "cell_clearance_rate": (0.01, 1.0),
    "viral_clearance_rate": (0.01, 2.0),
    "immune_onset_hours": (6.0, 240.0),
    "systemic_transfer_scale": (0.0, 4.0),
    "initial_nasal_load": (1e-4, 2.0),
}

ORGAN_ENTRY_BOUNDS: Final[tuple[float, float]] = (0.01, 1.0)


# The ODE seeds its inoculum in the nasal compartment and spreads outward
# through the airway, so it is a model of respiratory entry. Running a
# blood-borne or sexually transmitted pathogen through it returns a confident
# looking curve that means nothing, so those are refused rather than offered.
RESPIRATORY_PROFILES: Final[frozenset[str]] = frozenset(
    {
        "sars_cov_2_spike",
        "sars_cov_1_spike",
        "mers_cov_spike",
        "influenza",
        "nipah",
        "hendra",
        "enterovirus_d68",
        "bacterial_amr",
    }
)

NON_RESPIRATORY_REASON: Final[dict[str, str]] = {
    "lassa": "Enters by direct contact with rodent excreta, not by the airway.",
    "hiv_1": "Enters sexually or through blood, and targets circulating CD4+ T cells.",
}


def list_pathogen_profiles() -> dict[str, list[dict[str, Any]]]:
    """Profiles split into those this model can simulate and those it cannot.

    The excluded ones are returned with their reason rather than hidden: that
    a pathogen has measured receptor expression but still cannot be simulated
    here is a fact about the model, and worth saying.
    """
    simulatable: list[dict[str, Any]] = []
    excluded: list[dict[str, Any]] = []

    for profile, receptors in sorted(PATHOGEN_RECEPTOR_WEIGHTS.items()):
        entry = {
            "profile": profile,
            "catalog_id": PROFILE_TO_CATALOG_ID.get(profile),
            "receptors": sorted(receptors, key=lambda g: -receptors[g]),
            "receptor_weights": dict(receptors),
        }
        if profile in RESPIRATORY_PROFILES:
            simulatable.append(entry)
        else:
            excluded.append({**entry, "reason": NON_RESPIRATORY_REASON.get(profile, "")})

    return {"simulatable": simulatable, "excluded": excluded}


def _apply_factors(base: SimulationParams, factors: dict[str, float]) -> SimulationParams:
    """Scale the baseline parameters by a condition set, then clamp to bounds."""
    updates: dict[str, float] = {}
    for key, factor in factors.items():
        current = getattr(base, key, None)
        if current is None:
            continue
        lo, hi = PARAM_BOUNDS.get(key, (0.0, float("inf")))
        updates[key] = float(min(max(float(current) * float(factor), lo), hi))
    return replace(base, **updates) if updates else base


def _scale_entry_indices(
    entry_indices: dict[str, float],
    organ_factors: dict[str, float],
) -> dict[str, float]:
    lo, hi = ORGAN_ENTRY_BOUNDS
    return {
        organ: float(min(max(entry_indices.get(organ, 0.0) * organ_factors.get(organ, 1.0), lo), hi))
        for organ in ORGANS_ORDER
    }


def run_scenario(
    *,
    pathogen_profile: str,
    conditions: list[Condition],
    base_params: SimulationParams,
) -> dict[str, Any]:
    """Run one pathogen under one set of conditions."""
    combined = combine_conditions(conditions)
    params = _apply_factors(base_params, combined["param_factors"])
    params = replace(params, pathogen_profile=pathogen_profile)

    tropism = compute_organ_tropism_map(
        pathogen_profile=pathogen_profile,
        receptor_affinity_multiplier=params.receptor_affinity,
        furin_cleavage_multiplier=params.furin_cleavage_factor,
    )
    entry = _scale_entry_indices(
        tropism["entry_index_by_organ"], combined["organ_entry_factors"]
    )
    sim = _solve_coupled_system(params, entry)

    return {
        "condition_ids": combined["condition_ids"],
        "condition_labels": combined["condition_labels"],
        "applied_param_factors": {
            k: round(v, 4) for k, v in sorted(combined["param_factors"].items())
        },
        "applied_organ_entry_factors": {
            k: round(v, 4) for k, v in combined["organ_entry_factors"].items()
        },
        "effective_parameters": {
            key: round(float(getattr(params, key)), 5) for key in sorted(PARAM_BOUNDS)
        },
        "entry_index_by_organ": {k: round(v, 4) for k, v in entry.items()},
        "organ_metrics": sim["organ_metrics"],
        "total_systemic_auc": sim["total_systemic_auc"],
        "dominant_organ": sim["dominant_organ"],
        "immune_pressure": sim["immune_pressure"],
        "time_hours": sim["time_hours"],
        "organ_load_curves": {
            organ: sim["organs"][organ]["pathogen_load"] for organ in ORGANS_ORDER
        },
    }


def _severity_band(ratio: float) -> str:
    """Plain words for a burden ratio against baseline."""
    if ratio >= 2.0:
        return "much worse"
    if ratio >= 1.25:
        return "worse"
    if ratio > 0.8:
        return "about the same"
    if ratio > 0.5:
        return "better"
    return "much better"


def compare_scenarios(
    *,
    pathogen_profile: str,
    scenarios: list[dict[str, Any]],
    horizon_hours: float = 168.0,
    antibody_escape: float = 0.20,
    viability_factor: float = 0.95,
) -> dict[str, Any]:
    """Run one pathogen across several condition sets and report the differences.

    A baseline scenario is always run, whether or not the caller asked for it,
    so that "worse" and "better" have a fixed reference.
    """
    profiles = list_pathogen_profiles()
    if pathogen_profile not in PATHOGEN_RECEPTOR_WEIGHTS:
        return {
            "status": "unknown_pathogen",
            "message": (
                f"No receptor profile for '{pathogen_profile}'. A pathogen can only be simulated "
                "when its entry receptors have measured expression in the bundled HPA/GTEx table."
            ),
            "simulatable": [p["profile"] for p in profiles["simulatable"]],
        }

    if pathogen_profile not in RESPIRATORY_PROFILES:
        return {
            "status": "entry_route_not_modelled",
            "message": (
                f"'{pathogen_profile}' is not simulated here. "
                + NON_RESPIRATORY_REASON.get(pathogen_profile, "")
                + " This model seeds its inoculum in the nasal compartment, so it only answers "
                "for pathogens that enter through the airway."
            ),
            "simulatable": [p["profile"] for p in profiles["simulatable"]],
        }

    base_params = SimulationParams(
        pathogen_profile=pathogen_profile,
        antibody_escape=antibody_escape,
        viability_factor=viability_factor,
        horizon_hours=float(horizon_hours),
        num_points=int(round(float(horizon_hours))) + 1,
    )

    baseline_conditions, _ = resolve_conditions(baseline_condition_ids())
    baseline = run_scenario(
        pathogen_profile=pathogen_profile,
        conditions=baseline_conditions,
        base_params=base_params,
    )
    baseline["label"] = "Baseline"
    baseline["is_baseline"] = True
    baseline_auc = max(float(baseline["total_systemic_auc"]), 1e-9)

    results: list[dict[str, Any]] = [baseline]
    warnings: list[str] = []

    for raw in scenarios[:MAX_SCENARIOS]:
        requested = list(raw.get("condition_ids") or [])
        conditions, unknown = resolve_conditions(requested)
        if unknown:
            warnings.append(
                f"Scenario '{raw.get('label') or 'unnamed'}' asked for unknown "
                f"condition(s): {', '.join(unknown)}. They were left out."
            )
        if not conditions:
            continue

        run = run_scenario(
            pathogen_profile=pathogen_profile,
            conditions=conditions,
            base_params=base_params,
        )
        ratio = float(run["total_systemic_auc"]) / baseline_auc
        run["label"] = raw.get("label") or " + ".join(
            c.label for c in conditions if not c.is_baseline
        ) or "Baseline"
        run["is_baseline"] = False
        run["vs_baseline"] = {
            "total_auc_ratio": round(ratio, 4),
            "total_auc_delta_pct": round(100.0 * (ratio - 1.0), 2),
            "verdict": _severity_band(ratio),
            "organs": {
                organ: {
                    "auc_ratio": round(
                        float(run["organ_metrics"][organ]["auc_load"])
                        / max(float(baseline["organ_metrics"][organ]["auc_load"]), 1e-9),
                        4,
                    ),
                    "peak_delta_pct": round(
                        100.0
                        * (
                            float(run["organ_metrics"][organ]["peak_load"])
                            - float(baseline["organ_metrics"][organ]["peak_load"])
                        )
                        / max(float(baseline["organ_metrics"][organ]["peak_load"]), 1e-9),
                        2,
                    ),
                }
                for organ in ORGANS_ORDER
            },
        }
        results.append(run)

    shifted = [
        r
        for r in results[1:]
        if r.get("dominant_organ") and r["dominant_organ"] != baseline["dominant_organ"]
    ]

    return {
        "status": "ok",
        "pathogen_profile": pathogen_profile,
        "catalog_id": PROFILE_TO_CATALOG_ID.get(pathogen_profile),
        "horizon_hours": float(horizon_hours),
        "organs": list(ORGANS_ORDER),
        "baseline_condition_ids": baseline["condition_ids"],
        "scenarios": results,
        "tropism_shift": [
            {
                "label": r["label"],
                "dominant_organ": r["dominant_organ"],
                "baseline_dominant_organ": baseline["dominant_organ"],
            }
            for r in shifted
        ],
        "warnings": warnings,
        "disclaimer": MODELLING_DISCLAIMER,
    }
