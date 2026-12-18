"""Human Protein Atlas & GTEx receptor expression mapping onto target human organs."""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any

import numpy as np
import pandas as pd

from app.core.config import get_settings

ORGANS_ORDER: tuple[str, ...] = ("nasal", "lung", "gut", "cns", "liver")

# Anatomical / physiological access weights (e.g. blood-brain barrier limits CNS, mucosal barrier in gut)
PHYSIOLOGICAL_BARRIER_WEIGHTS: dict[str, float] = {
    "nasal": 1.00,  # Direct respiratory portal
    "lung": 0.92,   # Lower airway alveolar access
    "gut": 0.42,    # Gastric acid / mucin / mucosal barrier attenuates oral/systemic seeding
    "cns": 0.18,    # Blood-brain barrier restriction
    "liver": 0.35,  # Hepatic clearance / reticuloendothelial filtering
}

# Canonical receptor weights per pathogen profile
PATHOGEN_RECEPTOR_WEIGHTS: dict[str, dict[str, float]] = {
    "sars_cov_2_spike": {
        "ACE2": 0.48,
        "TMPRSS2": 0.22,
        "FURIN": 0.15,
        "NRP1": 0.10,
        "CTSL": 0.05,
    },
    "influenza": {
        "ST6GAL1": 0.45,
        "ST3GAL4": 0.35,
        "FURIN": 0.15,
        "TMPRSS2": 0.05,
    },
    "nipah": {
        "EFNB2": 0.55,
        "EFNB3": 0.30,
        "FURIN": 0.15,
    },
    "lassa": {
        "DAG1": 0.55,
        "LAMP1": 0.45,
    },
    "bacterial_amr": {
        "BSG": 0.35,
        "ANPEP": 0.35,
        "FURIN": 0.15,
        "CTSB": 0.15,
    },
    # Profiles below use the entry receptors documented for each pathogen in
    # pathogen_reference_catalog.json, which names a source per entry. Only
    # pathogens whose receptors appear in organ_receptor_expression.csv can be
    # listed: without measured expression there is nothing to map tropism onto.
    # The split of weight between a primary and its accessory receptors is a
    # modelling choice, as it is for the profiles above.
    "sars_cov_1_spike": {
        "ACE2": 0.55,
        "TMPRSS2": 0.25,
        "CTSL": 0.20,  # No polybasic furin site, so cathepsin entry carries more weight
    },
    "mers_cov_spike": {
        "DPP4": 0.55,
        "TMPRSS2": 0.25,
        "CTSL": 0.20,
    },
    "hendra": {
        "EFNB2": 0.55,
        "EFNB3": 0.30,
        "FURIN": 0.15,
    },
    "hiv_1": {
        "CD4": 0.50,
        "CCR5": 0.35,  # R5-tropic entry, the usual transmitted/founder phenotype
        "CXCR4": 0.15,  # X4 coreceptor use, typically later in infection
    },
    "enterovirus_d68": {
        "ST6GAL1": 0.70,
        "ST3GAL4": 0.30,
    },
}

# Which catalogue pathogen each simulation profile stands for, so the two
# halves of the app agree on what is being simulated.
PROFILE_TO_CATALOG_ID: dict[str, str] = {
    "sars_cov_2_spike": "sars_cov_2",
    "sars_cov_1_spike": "sars_cov_1",
    "mers_cov_spike": "mers_cov",
    "influenza": "influenza_a_h1n1",
    "nipah": "nipah",
    "hendra": "hendra",
    "lassa": "lassa",
    "hiv_1": "hiv_1",
    "enterovirus_d68": "enterovirus_d68",
}

# Standardized 3D anatomical coordinates for Three.js / React Three Fiber human digital twin
ORGAN_3D_METADATA: dict[str, dict[str, Any]] = {
    "nasal": {
        "label": "Nasal & Nasopharynx",
        "position_xyz": [0.0, 1.56, 0.14],
        "primary_role": "Upper respiratory entry portal & initial replication",
    },
    "lung": {
        "label": "Lungs & Bronchi",
        "position_xyz": [0.0, 1.18, 0.04],
        "primary_role": "Lower respiratory parenchymal & alveolar spread",
    },
    "gut": {
        "label": "Gastrointestinal Tract",
        "position_xyz": [0.0, 0.72, 0.06],
        "primary_role": "Enteric ACE2/TMPRSS2 high-expression reservoir",
    },
    "cns": {
        "label": "Brain & CNS",
        "position_xyz": [0.0, 1.72, 0.0],
        "primary_role": "Blood-brain barrier gated neuro-invasive compartment",
    },
    "liver": {
        "label": "Liver",
        "position_xyz": [-0.14, 0.90, 0.06],
        "primary_role": "Hepatic vascular filtration & systemic spillover",
    },
}


@dataclass
class OrganTropismProfile:
    """Computed organ-level receptor expression & pathogen entry susceptibility."""

    organ: str
    label: str
    position_xyz: list[float]
    raw_receptor_score: float
    tropism_entry_index: float
    physiological_barrier_factor: float
    dominant_receptors: list[str]
    receptor_breakdown: list[dict[str, Any]] = field(default_factory=list)
    scientific_note: str = (
        "Host receptor expression indicates biological entry context, not standalone clinical certainty."
    )


@lru_cache(maxsize=1)
def load_organ_receptor_table() -> pd.DataFrame:
    """Load curated HPA Consensus + GTEx + HPA Normal IHC organ receptor table."""
    settings = get_settings()
    return pd.read_csv(settings.DATA_CURATED_DIR / "organ_receptor_expression.csv")


def compute_organ_tropism_map(
    *,
    pathogen_profile: str = "sars_cov_2_spike",
    receptor_affinity_multiplier: float = 1.0,
    furin_cleavage_multiplier: float = 1.0,
    custom_receptor_weights: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Map surface-protein affinity & cleavage shifts onto HPA/GTEx organ receptor profiles."""
    df = load_organ_receptor_table()
    base_weights = dict(
        PATHOGEN_RECEPTOR_WEIGHTS.get(pathogen_profile, PATHOGEN_RECEPTOR_WEIGHTS["sars_cov_2_spike"])
    )
    if custom_receptor_weights:
        for k, v in custom_receptor_weights.items():
            if k in set(df["gene_symbol"]):
                base_weights[k] = max(0.0, float(v))

    weight_sum = sum(base_weights.values()) or 1.0
    weights = {k: v / weight_sum for k, v in base_weights.items()}

    organ_profiles: list[dict[str, Any]] = []
    entry_index_by_organ: dict[str, float] = {}

    for organ in ORGANS_ORDER:
        sub = df[df["organ"] == organ]
        breakdown: list[dict[str, Any]] = []
        weighted_score = 0.0
        for gene, w in weights.items():
            row = sub[sub["gene_symbol"] == gene]
            if row.empty:
                continue
            r0 = row.iloc[0]
            norm_idx = float(r0["normalized_expression_index"])
            # Furin cleavage enhancement amplifies FURIN/NRP1/TMPRSS2 priming contribution
            gene_mult = 1.0
            if gene in ("ACE2", "EFNB2", "DAG1", "ST6GAL1"):
                gene_mult = float(np.clip(receptor_affinity_multiplier, 0.1, 4.0))
            elif gene in ("FURIN", "NRP1", "TMPRSS2"):
                gene_mult = float(np.clip(furin_cleavage_multiplier, 0.5, 3.0))

            effective = norm_idx * gene_mult
            weighted_score += w * effective
            breakdown.append(
                {
                    "gene_symbol": gene,
                    "weight": round(w, 4),
                    "normalized_expression": round(norm_idx, 4),
                    "effective_contribution": round(w * effective, 4),
                    "hpa_consensus_mean_ntpm": float(r0["hpa_consensus_mean_ntpm"]),
                    "gtex_mean_ntpm": float(r0["gtex_mean_ntpm"]),
                    "hpa_ihc_max_score": None if pd.isna(r0["hpa_ihc_max_score"]) else float(r0["hpa_ihc_max_score"]),
                    "hpa_ihc_levels": str(r0["hpa_ihc_levels"]),
                    "data_quality": str(r0["data_quality"]),
                    "source_tissues_rna": str(r0["source_tissues_rna"]),
                    "source_tissues_ihc": str(r0["source_tissues_ihc"]),
                }
            )

        breakdown.sort(key=lambda x: x["effective_contribution"], reverse=True)
        barrier = PHYSIOLOGICAL_BARRIER_WEIGHTS[organ]
        # Saturating Michaelis-Menten style receptor engagement combined with physiological barrier
        tropism_idx = round(float(barrier * (1.6 * weighted_score / (0.45 + weighted_score))), 4)
        entry_index_by_organ[organ] = tropism_idx

        meta = ORGAN_3D_METADATA[organ]
        organ_profiles.append(
            {
                "organ": organ,
                "label": meta["label"],
                "position_xyz": meta["position_xyz"],
                "primary_role": meta["primary_role"],
                "raw_receptor_score": round(float(weighted_score), 4),
                "physiological_barrier_factor": barrier,
                "tropism_entry_index": tropism_idx,
                "dominant_receptors": [b["gene_symbol"] for b in breakdown[:3]],
                "receptor_breakdown": breakdown,
                "provenance": "Human Protein Atlas (Consensus RNA + GTEx + Normal IHC)",
            }
        )

    total_tropism = sum(entry_index_by_organ.values()) or 1.0
    for op in organ_profiles:
        op["relative_tropism_share_pct"] = round(100.0 * op["tropism_entry_index"] / total_tropism, 2)

    return {
        "pathogen_profile": pathogen_profile,
        "receptor_affinity_multiplier": receptor_affinity_multiplier,
        "furin_cleavage_multiplier": furin_cleavage_multiplier,
        "receptor_weights": {k: round(v, 4) for k, v in weights.items()},
        "organs": organ_profiles,
        "entry_index_by_organ": entry_index_by_organ,
    }
