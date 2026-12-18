"""Tests for HPA/GTEx organ tropism, coupled ODE mechanistic sensitivity, and vulnerability targets."""

from __future__ import annotations

from app.simulation.ode_simulator import SimulationParams, run_coupled_ode_simulation
from app.tropism.receptor_mapper import ORGANS_ORDER, compute_organ_tropism_map
from app.vulnerability.finder import (
    build_3dmol_heatmap,
    find_conserved_vulnerability_regions,
)


def test_organ_tropism_covers_all_five_compartments() -> None:
    trop = compute_organ_tropism_map(
        pathogen_profile="sars_cov_2_spike",
        receptor_affinity_multiplier=1.4,
        furin_cleavage_multiplier=1.2,
    )
    assert len(trop["organs"]) == 5
    returned_organs = tuple(o["organ"] for o in trop["organs"])
    assert returned_organs == ORGANS_ORDER
    for org in trop["organs"]:
        assert org["tropism_entry_index"] > 0.0
        assert len(org["receptor_breakdown"]) >= 3


def test_ode_curves_react_quantitatively_to_affinity_and_neutralization() -> None:
    base = run_coupled_ode_simulation(
        SimulationParams(receptor_affinity=1.0, neutralization_rate=0.35, antibody_escape=0.20),
        include_wildtype_comparison=False,
    )["simulation"]
    high_aff = run_coupled_ode_simulation(
        SimulationParams(receptor_affinity=2.2, neutralization_rate=0.35, antibody_escape=0.20),
        include_wildtype_comparison=False,
    )["simulation"]
    high_neut = run_coupled_ode_simulation(
        SimulationParams(receptor_affinity=1.0, neutralization_rate=1.35, antibody_escape=0.20),
        include_wildtype_comparison=False,
    )["simulation"]
    low_viab = run_coupled_ode_simulation(
        SimulationParams(receptor_affinity=1.0, neutralization_rate=0.35, viability_factor=0.05),
        include_wildtype_comparison=False,
    )["simulation"]

    assert high_aff["total_systemic_auc"] > base["total_systemic_auc"] * 1.15
    assert high_neut["total_systemic_auc"] < base["total_systemic_auc"] * 0.50
    assert low_viab["total_systemic_auc"] < base["total_systemic_auc"] * 0.15

    # Every organ's peak load rises with receptor affinity and drops with neutralization
    for organ in ("lung", "gut", "cns", "liver"):
        assert high_aff["organ_metrics"][organ]["peak_load"] > base["organ_metrics"][organ]["peak_load"]
        assert high_neut["organ_metrics"][organ]["peak_load"] < base["organ_metrics"][organ]["peak_load"]


def test_conserved_vulnerability_and_3dmol_payload() -> None:
    vuln = find_conserved_vulnerability_regions(top_n=8, user_mutated_sites=[417, 484, 501])
    assert len(vuln["target_regions"]) == 8
    assert len(vuln["orthogonal_combinations"]) >= 1
    ret = vuln["retrospective_validation"]
    assert ret["conserved_sites_omicron_hit_rate"] < ret["non_conserved_sites_omicron_hit_rate"]

    hm = build_3dmol_heatmap("6M0J", user_mutations=[{"site": 501, "mutation": "N501Y", "escape_probability": 0.92}])
    assert hm["pdb_id"] == "6M0J"
    assert hm["residue_count"] == 194
    assert 501 in hm["user_mutated_sites"]
