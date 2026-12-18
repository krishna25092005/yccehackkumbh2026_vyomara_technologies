"""Leakage-free biochemical, structural, and ESM2 feature construction."""

from __future__ import annotations

from functools import lru_cache
from typing import Any

import numpy as np
import pandas as pd
from Bio.Align import substitution_matrices

from app.core.config import get_settings
from app.ml.esm2_extractor import AA_ORDER, load_or_compute_spike_esm2_cache

# Standard Kyte-Doolittle hydrophobicity, side-chain molecular weight (Da), and charge at pH 7.4
KYTE_DOOLITTLE: dict[str, float] = {
    "A": 1.8, "C": 2.5, "D": -3.5, "E": -3.5, "F": 2.8,
    "G": -0.4, "H": -3.2, "I": 4.5, "K": -3.9, "L": 3.8,
    "M": 1.9, "N": -3.5, "P": -1.6, "Q": -3.5, "R": -4.5,
    "S": -0.8, "T": -0.7, "V": 4.2, "W": -0.9, "Y": -1.3,
}

AA_MW: dict[str, float] = {
    "A": 89.1, "C": 121.2, "D": 133.1, "E": 147.1, "F": 165.2,
    "G": 75.1, "H": 155.2, "I": 131.2, "K": 146.2, "L": 131.2,
    "M": 149.2, "N": 132.1, "P": 115.1, "Q": 146.1, "R": 174.2,
    "S": 105.1, "T": 119.1, "V": 117.1, "W": 204.2, "Y": 181.2,
}

AA_CHARGE: dict[str, float] = {
    "D": -1.0, "E": -1.0, "K": 1.0, "R": 1.0, "H": 0.1,
}

BLOSUM62 = substitution_matrices.load("BLOSUM62")

# Strictly pre-cutoff / sequence-intrinsic feature columns (ZERO post-cutoff leakage)
SPIKE_FEATURE_COLUMNS: list[str] = [
    "esm2_llr",
    "esm2_mut_prob",
    "esm2_wt_prob",
    "esm2_site_entropy",
    "accessibility_wcn",
    "fitness_eve",
    "ace2_dist_clamped",
    "is_ace2_contact",
    "ab_footprint_count",
    "ab_footprint_fraction",
    "eisenberg_weiss_diff",
    "charge_diff",
    "abs_charge_diff",
    "size_diff",
    "abs_size_diff",
    "blsm62_diff",
    "kyte_doolittle_diff",
    "mw_diff",
    "is_ntd",
    "is_rbd",
    "is_rbm",
    "is_furin",
    "is_s2",
    "site_norm",
] + [f"esm2_pca_{i}" for i in range(16)]


def compute_aa_pair_deltas(wt: str, mut: str) -> dict[str, float]:
    """Compute intrinsic physicochemical deltas for an amino acid substitution."""
    wt_u = wt.upper()
    mut_u = mut.upper()
    kd_diff = KYTE_DOOLITTLE.get(mut_u, 0.0) - KYTE_DOOLITTLE.get(wt_u, 0.0)
    mw_diff = AA_MW.get(mut_u, 120.0) - AA_MW.get(wt_u, 120.0)
    chg_diff = AA_CHARGE.get(mut_u, 0.0) - AA_CHARGE.get(wt_u, 0.0)
    try:
        blsm = float(BLOSUM62[wt_u, mut_u] - BLOSUM62[wt_u, wt_u])
    except (KeyError, IndexError, TypeError, ValueError):
        blsm = -2.0
    return {
        "kyte_doolittle_diff": kd_diff,
        "mw_diff": mw_diff,
        "charge_delta_calc": chg_diff,
        "blsm62_delta_calc": blsm,
    }


@lru_cache(maxsize=1)
def load_spike_reference_tables() -> tuple[pd.DataFrame, pd.DataFrame, dict[str, np.ndarray]]:
    """Load curated Spike structural features, AA dissimilarity metrics, and ESM2 cache."""
    settings = get_settings()
    site_df = pd.read_csv(settings.DATA_CURATED_DIR / "spike_structural_features.csv")
    mut_df = pd.read_csv(settings.DATA_CURATED_DIR / "spike_mutations_curated.csv")
    from app.bio.alignment import load_wuhan_spike_references

    _, spike_prot = load_wuhan_spike_references()
    esm_cache = load_or_compute_spike_esm2_cache(spike_prot)
    return site_df, mut_df, esm_cache


def build_spike_feature_dataframe(
    df_mutations: pd.DataFrame,
    esm_cache: dict[str, np.ndarray],
    pca_components: np.ndarray | None = None,
    pca_mean: np.ndarray | None = None,
) -> tuple[pd.DataFrame, np.ndarray, np.ndarray]:
    """Construct the strictly leakage-free Spike mutation feature matrix.

    If pca_components/pca_mean are omitted, fits PCA strictly on the WT ESM2 site embeddings
    (sequence-intrinsic UniRef50 representations, never touching post-cutoff labels).
    """
    site_embs = esm_cache["embeddings"]  # (1273, 320)
    if pca_components is None or pca_mean is None:
        pca_mean = site_embs.mean(axis=0, keepdims=True)
        centered = site_embs - pca_mean
        _, _, vt = np.linalg.svd(centered, full_matrices=False)
        pca_components = vt[:16]  # (16, 320)

    site_pca = (site_embs - pca_mean) @ pca_components.T  # (1273, 16)

    llr_mat = esm_cache["llr_matrix"]
    ent_vec = esm_cache["site_entropy"]
    wtp_vec = esm_cache["wt_prob"]

    sites = df_mutations["i"].astype(int).to_numpy()
    muts = df_mutations["mut"].astype(str).to_numpy()
    wts = df_mutations["wt"].astype(str).to_numpy()

    n = len(df_mutations)
    esm_llr = np.zeros(n, dtype=np.float32)
    esm_mut_prob = np.zeros(n, dtype=np.float32)
    esm_wt_prob = np.zeros(n, dtype=np.float32)
    esm_ent = np.zeros(n, dtype=np.float32)
    kd_diff = np.zeros(n, dtype=np.float32)
    mw_diff = np.zeros(n, dtype=np.float32)
    blsm_calc = np.zeros(n, dtype=np.float32)

    for idx in range(n):
        s_idx = min(max(sites[idx] - 1, 0), llr_mat.shape[0] - 1)
        m_aa = muts[idx]
        w_aa = wts[idx]
        m_pos = AA_ORDER.find(m_aa)
        esm_wt_prob[idx] = float(wtp_vec[s_idx])
        esm_ent[idx] = float(ent_vec[s_idx])
        if m_pos >= 0:
            llr_val = float(llr_mat[s_idx, m_pos])
            esm_llr[idx] = llr_val
            esm_mut_prob[idx] = float(np.clip(esm_wt_prob[idx] * np.exp(llr_val), 1e-7, 1.0))
        else:
            esm_llr[idx] = -6.0
            esm_mut_prob[idx] = 1e-5
        deltas = compute_aa_pair_deltas(w_aa, m_aa)
        kd_diff[idx] = deltas["kyte_doolittle_diff"]
        mw_diff[idx] = deltas["mw_diff"]
        blsm_calc[idx] = deltas["blsm62_delta_calc"]

    out = pd.DataFrame(index=df_mutations.index)
    out["esm2_llr"] = esm_llr
    out["esm2_mut_prob"] = esm_mut_prob
    out["esm2_wt_prob"] = esm_wt_prob
    out["esm2_site_entropy"] = esm_ent
    out["accessibility_wcn"] = df_mutations["accessibility_wcn"].fillna(df_mutations["accessibility_wcn"].median()).astype(float)
    out["fitness_eve"] = df_mutations["fitness_eve"].fillna(df_mutations["fitness_eve"].median()).astype(float)
    out["ace2_dist_clamped"] = df_mutations["ace2_contact_dist_angstrom"].fillna(35.0).clip(0.0, 35.0).astype(float)
    out["is_ace2_contact"] = df_mutations["is_ace2_contact"].fillna(False).astype(float)
    out["ab_footprint_count"] = df_mutations["ab_footprint_count"].fillna(0.0).astype(float)
    out["ab_footprint_fraction"] = df_mutations["ab_footprint_fraction"].fillna(0.0).astype(float)
    out["eisenberg_weiss_diff"] = df_mutations["eisenberg_weiss_diff"].fillna(pd.Series(kd_diff * 0.25, index=df_mutations.index)).astype(float)
    out["charge_diff"] = df_mutations["charge_diff"].fillna(0.0).astype(float)
    out["abs_charge_diff"] = out["charge_diff"].abs()
    out["size_diff"] = df_mutations["size_diff"].fillna(pd.Series(mw_diff, index=df_mutations.index)).astype(float)
    out["abs_size_diff"] = out["size_diff"].abs()
    out["blsm62_diff"] = df_mutations["blsm62_diff"].fillna(pd.Series(blsm_calc, index=df_mutations.index)).astype(float)
    out["kyte_doolittle_diff"] = kd_diff
    out["mw_diff"] = mw_diff
    out["is_ntd"] = ((sites >= 14) & (sites <= 305)).astype(float)
    out["is_rbd"] = ((sites >= 319) & (sites <= 541)).astype(float)
    out["is_rbm"] = ((sites >= 438) & (sites <= 506)).astype(float)
    out["is_furin"] = ((sites >= 675) & (sites <= 692)).astype(float)
    out["is_s2"] = (sites >= 686).astype(float)
    out["site_norm"] = sites.astype(float) / 1273.0

    site_indices = np.clip(sites - 1, 0, site_pca.shape[0] - 1)
    pca_block = site_pca[site_indices]
    for c in range(16):
        out[f"esm2_pca_{c}"] = pca_block[:, c]

    return out[SPIKE_FEATURE_COLUMNS], pca_components, pca_mean


def featurize_single_spike_mutation(
    site: int,
    wt: str,
    mut: str,
    site_df: pd.DataFrame,
    esm_cache: dict[str, np.ndarray],
    pca_components: np.ndarray,
    pca_mean: np.ndarray,
    aa_df: pd.DataFrame | None = None,
    mut_df: pd.DataFrame | None = None,
) -> dict[str, Any]:
    """Build a feature dict for one called Spike mutation at live inference time."""
    mut_key = f"{wt}{site}{mut}"
    exact_mut = mut_df[mut_df["mutation"] == mut_key] if mut_df is not None else pd.DataFrame()
    row = site_df[site_df["i"] == site]
    if not exact_mut.empty:
        em0 = exact_mut.iloc[0]
        acc_wcn = float(em0["accessibility_wcn"]) if pd.notna(em0["accessibility_wcn"]) else float(site_df["accessibility_wcn"].median())
        fit_eve = float(em0["fitness_eve"]) if pd.notna(em0["fitness_eve"]) else float(site_df["fitness_eve_mean"].median())
        ace2_dist = float(em0["ace2_contact_dist_angstrom"]) if pd.notna(em0["ace2_contact_dist_angstrom"]) else 35.0
        is_ace2 = float(bool(em0["is_ace2_contact"]))
        ab_cnt = float(em0["ab_footprint_count"]) if pd.notna(em0["ab_footprint_count"]) else 0.0
        ab_frac = float(em0["ab_footprint_fraction"]) if pd.notna(em0["ab_footprint_fraction"]) else 0.0
    elif row.empty:
        acc_wcn = float(site_df["accessibility_wcn"].median())
        fit_eve = float(site_df["fitness_eve_mean"].median())
        ace2_dist = 35.0
        is_ace2 = 0.0
        ab_cnt = 0.0
        ab_frac = 0.0
    else:
        r0 = row.iloc[0]
        acc_wcn = float(r0["accessibility_wcn"]) if pd.notna(r0["accessibility_wcn"]) else float(site_df["accessibility_wcn"].median())
        fit_eve = float(r0["fitness_eve_mean"]) if pd.notna(r0["fitness_eve_mean"]) else float(site_df["fitness_eve_mean"].median())
        ace2_dist = float(r0["ace2_contact_dist_angstrom"]) if pd.notna(r0["ace2_contact_dist_angstrom"]) else 35.0
        is_ace2 = float(bool(r0["is_ace2_contact"]))
        ab_cnt = float(r0["ab_footprint_count"]) if pd.notna(r0["ab_footprint_count"]) else 0.0
        ab_frac = float(r0["ab_footprint_fraction"]) if pd.notna(r0["ab_footprint_fraction"]) else 0.0

    deltas = compute_aa_pair_deltas(wt, mut)
    ew_diff = deltas["kyte_doolittle_diff"] * 0.25
    chg_diff = deltas["charge_delta_calc"]
    sz_diff = deltas["mw_diff"]
    blsm_diff = deltas["blsm62_delta_calc"]

    if aa_df is not None:
        m_aa = aa_df[(aa_df["wt"] == wt) & (aa_df["mut"] == mut)]
        if not m_aa.empty:
            ew_diff = float(m_aa["eisenberg_weiss_diff"].iloc[0])
            chg_diff = float(m_aa["charge_diff"].iloc[0])
            sz_diff = float(m_aa["size_diff"].iloc[0])
            blsm_diff = float(m_aa["blsm62_diff"].iloc[0])

    s_idx = min(max(site - 1, 0), esm_cache["embeddings"].shape[0] - 1)
    m_pos = AA_ORDER.find(mut)
    wt_prob = float(esm_cache["wt_prob"][s_idx])
    ent = float(esm_cache["site_entropy"][s_idx])
    llr = float(esm_cache["llr_matrix"][s_idx, m_pos]) if m_pos >= 0 else -6.0
    mut_prob = float(np.clip(wt_prob * np.exp(llr), 1e-7, 1.0)) if m_pos >= 0 else 1e-5
    pca_vals = ((esm_cache["embeddings"][s_idx : s_idx + 1] - pca_mean) @ pca_components.T)[0]

    feat: dict[str, Any] = {
        "esm2_llr": llr,
        "esm2_mut_prob": mut_prob,
        "esm2_wt_prob": wt_prob,
        "esm2_site_entropy": ent,
        "accessibility_wcn": acc_wcn,
        "fitness_eve": fit_eve,
        "ace2_dist_clamped": min(max(ace2_dist, 0.0), 35.0),
        "is_ace2_contact": is_ace2,
        "ab_footprint_count": ab_cnt,
        "ab_footprint_fraction": ab_frac,
        "eisenberg_weiss_diff": ew_diff,
        "charge_diff": chg_diff,
        "abs_charge_diff": abs(chg_diff),
        "size_diff": sz_diff,
        "abs_size_diff": abs(sz_diff),
        "blsm62_diff": blsm_diff,
        "kyte_doolittle_diff": deltas["kyte_doolittle_diff"],
        "mw_diff": deltas["mw_diff"],
        "is_ntd": float(14 <= site <= 305),
        "is_rbd": float(319 <= site <= 541),
        "is_rbm": float(438 <= site <= 506),
        "is_furin": float(675 <= site <= 692),
        "is_s2": float(site >= 686),
        "site_norm": float(site) / 1273.0,
    }
    for c in range(16):
        feat[f"esm2_pca_{c}"] = float(pca_vals[c])
    return feat
