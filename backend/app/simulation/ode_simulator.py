"""Coupled 5-organ within-host pathogen & immune kinetics solved via SciPy solve_ivp."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

import numpy as np
from scipy.integrate import solve_ivp

from app.tropism.receptor_mapper import ORGANS_ORDER, compute_organ_tropism_map

# Directional anatomical transfer coefficients (1 / hour) between compartments:
# Index order matches ORGANS_ORDER = ("nasal", "lung", "gut", "cns", "liver")
BASE_TRANSFER_MATRIX = np.array(
    [
        # to:  nasal   lung    gut     cns     liver    | from:
        [0.000, 0.032, 0.014, 0.0018, 0.004],  # nasal (aspiration -> lung, swallow -> gut, olfactory/blood -> cns/liver)
        [0.006, 0.000, 0.004, 0.0022, 0.012],  # lung (hematogenous spillover -> liver/cns/gut)
        [0.000, 0.002, 0.000, 0.0008, 0.015],  # gut (portal vein -> liver)
        [0.000, 0.0005, 0.000, 0.000, 0.001],  # cns
        [0.000, 0.003, 0.003, 0.0010, 0.000],  # liver (systemic circulation)
    ],
    dtype=np.float64,
)


@dataclass
class SimulationParams:
    """Mechanistic parameters governing coupled multi-organ ODE kinetics."""

    pathogen_profile: str = "sars_cov_2_spike"
    receptor_affinity: float = 1.0          # Live slider: >1 increases entry rate proportionally
    furin_cleavage_factor: float = 1.0      # Live slider: modulates respiratory/protease priming
    neutralization_rate: float = 0.35       # Live slider: antibody / drug neutralization pressure (1/hr)
    antibody_escape: float = 0.20           # Variant escape fraction in [0, 0.95]
    viability_factor: float = 0.95          # Variant replicative viability in [0, 1.0]
    base_replication_rate: float = 0.95     # Viral production rate per infected cell fraction
    base_infection_rate: float = 0.36       # Baseline host entry rate constant
    cell_clearance_rate: float = 0.09       # Infected cell turnover / death (1/hr)
    viral_clearance_rate: float = 0.14      # Baseline mucociliary / innate viral clearance (1/hr)
    immune_onset_hours: float = 36.0        # Adaptive antibody ramp-up midpoint (hours)
    systemic_transfer_scale: float = 1.0    # Multiplier on inter-organ dissemination matrix
    initial_nasal_load: float = 0.05        # Initial normalized inoculum in nasal compartment
    horizon_hours: float = 168.0            # 7-day simulation window
    num_points: int = 169                   # Hourly time grid


def _solve_coupled_system(
    params: SimulationParams,
    entry_indices: dict[str, float],
) -> dict[str, Any]:
    n_org = len(ORGANS_ORDER)
    trop_vec = np.array([max(entry_indices[o], 0.01) for o in ORGANS_ORDER], dtype=np.float64)
    transfer = BASE_TRANSFER_MATRIX * float(np.clip(params.systemic_transfer_scale, 0.0, 4.0))

    # Effective per-organ entry & replication rates react quantitatively to affinity, viability & tropism
    aff = float(np.clip(params.receptor_affinity, 0.05, 5.0))
    viab = float(np.clip(params.viability_factor, 0.0, 1.2))
    beta_vec = params.base_infection_rate * aff * viab * trop_vec
    prod_vec = params.base_replication_rate * viab * (0.65 + 0.55 * trop_vec)
    escape_eff = float(np.clip(params.antibody_escape, 0.0, 0.95))
    neut_base = float(np.clip(params.neutralization_rate, 0.0, 5.0))

    # State layout: [U_0..4, I_0..4, V_0..4, A] -> 16 coupled ODE variables
    y0 = np.zeros(3 * n_org + 1, dtype=np.float64)
    y0[0:n_org] = 1.0  # Uninfected target cells normalized to 1.0
    y0[2 * n_org] = float(np.clip(params.initial_nasal_load, 1e-4, 2.0))  # Initial inoculum in nasal portal
    y0[3 * n_org] = 0.05  # Baseline preexisting/innate humoral reactivity

    def rhs(t: float, y: np.ndarray) -> np.ndarray:
        U = np.maximum(y[0:n_org], 0.0)
        I = np.maximum(y[n_org : 2 * n_org], 0.0)
        V = np.maximum(y[2 * n_org : 3 * n_org], 0.0)
        A = float(np.clip(y[3 * n_org], 0.0, 1.0))

        # Effective neutralization pressure combines baseline prophylaxis/therapy & adaptive immunity,
        # attenuated by the variant's antibody escape fraction.
        effective_neut = neut_base * (1.0 - 0.85 * escape_eff) * (0.35 + 1.65 * A)

        infection_flux = beta_vec * U * V
        dU = -infection_flux + 0.015 * np.maximum(1.0 - U - I, 0.0)
        dI = infection_flux - (params.cell_clearance_rate + 0.04 * (1.0 - 0.6 * escape_eff) * A) * I

        # Coupled inter-organ flux: inflow - outflow
        inflow = transfer.T @ V
        outflow = transfer.sum(axis=1) * V
        dV = prod_vec * I - (params.viral_clearance_rate + effective_neut) * V + inflow - outflow

        # Smooth logistic immune activation after immune_onset_hours driven by total pathogen burden
        total_v = float(V.sum())
        onset_gate = 1.0 / (1.0 + math.exp(-0.18 * (t - params.immune_onset_hours)))
        antigen_drive = total_v / (0.12 + total_v)
        dA = 0.08 * onset_gate * (0.25 + 0.75 * antigen_drive) * (1.0 - A) - 0.005 * A

        return np.concatenate([dU, dI, dV, np.array([dA])])

    t_eval = np.linspace(0.0, params.horizon_hours, params.num_points)
    sol = solve_ivp(
        rhs,
        (0.0, params.horizon_hours),
        y0,
        t_eval=t_eval,
        method="RK45",
        rtol=1e-6,
        atol=1e-8,
    )
    if not sol.success:
        raise RuntimeError(f"ODE solver failed: {sol.message}")

    curves: dict[str, dict[str, list[float]]] = {}
    metrics: dict[str, dict[str, float]] = {}
    total_auc = 0.0

    for idx, organ in enumerate(ORGANS_ORDER):
        u_arr = np.clip(sol.y[idx], 0.0, 1.0)
        i_arr = np.clip(sol.y[n_org + idx], 0.0, 1.0)
        v_arr = np.maximum(sol.y[2 * n_org + idx], 0.0)

        auc = float(np.trapezoid(v_arr, t_eval))
        peak_idx = int(np.argmax(v_arr))
        peak_val = float(v_arr[peak_idx])
        peak_t = float(t_eval[peak_idx])
        total_auc += auc

        curves[organ] = {
            "pathogen_load": [round(float(x), 5) for x in v_arr],
            "infected_cell_fraction": [round(float(x), 5) for x in i_arr],
            "susceptible_cell_fraction": [round(float(x), 5) for x in u_arr],
        }
        metrics[organ] = {
            "peak_load": round(peak_val, 5),
            "time_to_peak_hours": round(peak_t, 2),
            "auc_load": round(auc, 4),
            "final_load": round(float(v_arr[-1]), 5),
            "max_infected_pct": round(float(np.max(i_arr) * 100.0), 2),
            "tropism_entry_index": round(float(entry_indices[organ]), 4),
        }

    for organ in ORGANS_ORDER:
        metrics[organ]["organ_burden_share_pct"] = (
            round(100.0 * metrics[organ]["auc_load"] / total_auc, 2) if total_auc > 1e-9 else 0.0
        )

    immune_curve = [round(float(x), 5) for x in np.clip(sol.y[3 * n_org], 0.0, 1.0)]

    # Generate timeline scrubber snapshots (every ~12 hours + final) for 3D Human Body UX
    snapshot_hours = [0, 6, 12, 24, 36, 48, 72, 96, 120, 144, int(params.horizon_hours)]
    snapshots: list[dict[str, Any]] = []
    for h in snapshot_hours:
        t_idx = int(np.argmin(np.abs(t_eval - float(h))))
        snapshots.append(
            {
                "hour": round(float(t_eval[t_idx]), 1),
                "immune_pressure": immune_curve[t_idx],
                "organs": {
                    organ: curves[organ]["pathogen_load"][t_idx]
                    for organ in ORGANS_ORDER
                },
            }
        )

    return {
        "time_hours": [round(float(t), 2) for t in t_eval],
        "immune_pressure": immune_curve,
        "organs": curves,
        "organ_metrics": metrics,
        "total_systemic_auc": round(total_auc, 4),
        "dominant_organ": max(ORGANS_ORDER, key=lambda o: metrics[o]["auc_load"]),
        "timeline_snapshots": snapshots,
    }


def run_coupled_ode_simulation(
    params: SimulationParams,
    custom_receptor_weights: dict[str, float] | None = None,
    include_wildtype_comparison: bool = True,
) -> dict[str, Any]:
    """Run mechanistic receptor-tropism mapping and coupled multi-organ ODE simulation."""
    tropism = compute_organ_tropism_map(
        pathogen_profile=params.pathogen_profile,
        receptor_affinity_multiplier=params.receptor_affinity,
        furin_cleavage_multiplier=params.furin_cleavage_factor,
        custom_receptor_weights=custom_receptor_weights,
    )
    sim_out = _solve_coupled_system(params, tropism["entry_index_by_organ"])

    comparison = None
    if include_wildtype_comparison:
        wt_params = SimulationParams(
            pathogen_profile=params.pathogen_profile,
            receptor_affinity=1.0,
            furin_cleavage_factor=1.0,
            neutralization_rate=params.neutralization_rate,
            antibody_escape=0.0,
            viability_factor=1.0,
            base_replication_rate=params.base_replication_rate,
            base_infection_rate=params.base_infection_rate,
            cell_clearance_rate=params.cell_clearance_rate,
            viral_clearance_rate=params.viral_clearance_rate,
            immune_onset_hours=params.immune_onset_hours,
            systemic_transfer_scale=params.systemic_transfer_scale,
            initial_nasal_load=params.initial_nasal_load,
            horizon_hours=params.horizon_hours,
            num_points=params.num_points,
        )
        wt_trop = compute_organ_tropism_map(
            pathogen_profile=params.pathogen_profile,
            receptor_affinity_multiplier=1.0,
            furin_cleavage_multiplier=1.0,
            custom_receptor_weights=custom_receptor_weights,
        )
        wt_out = _solve_coupled_system(wt_params, wt_trop["entry_index_by_organ"])
        wt_total = max(wt_out["total_systemic_auc"], 1e-6)
        comparison = {
            "wildtype_total_auc": wt_out["total_systemic_auc"],
            "variant_vs_wildtype_auc_ratio": round(sim_out["total_systemic_auc"] / wt_total, 4),
            "variant_vs_wildtype_auc_delta_pct": round(
                100.0 * (sim_out["total_systemic_auc"] - wt_total) / wt_total, 2
            ),
            "wildtype_organs": wt_out["organs"],
            "wildtype_organ_metrics": wt_out["organ_metrics"],
        }

    return {
        "parameters": {
            "pathogen_profile": params.pathogen_profile,
            "receptor_affinity": params.receptor_affinity,
            "furin_cleavage_factor": params.furin_cleavage_factor,
            "neutralization_rate": params.neutralization_rate,
            "antibody_escape": params.antibody_escape,
            "viability_factor": params.viability_factor,
            "horizon_hours": params.horizon_hours,
        },
        "tropism": tropism,
        "simulation": sim_out,
        "wildtype_comparison": comparison,
    }
