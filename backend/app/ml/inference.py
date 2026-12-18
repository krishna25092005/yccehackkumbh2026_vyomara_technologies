"""Live inference engine for mutation escape, viability, tropism shift, and decoy separation."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any

import joblib
import numpy as np
import pandas as pd

from app.bio.alignment import (
    AlignmentResult,
    align_spike_record,
    align_viral_panel_record,
    load_viral_panel_references,
)
from app.bio.bacterial_amr import BacterialAMRMatch, screen_bacterial_amr
from app.bio.fasta_parser import ParsedSequenceRecord, parse_fasta_content
from app.core.config import get_settings
from app.ml.esm2_extractor import AA_ORDER, load_or_compute_named_esm2_cache
from app.ml.features import (
    SPIKE_FEATURE_COLUMNS,
    compute_aa_pair_deltas,
    featurize_single_spike_mutation,
    load_spike_reference_tables,
)
from app.ml.trainer import BACTERIAL_FEATURE_COLUMNS, _featurize_bacterial_point

FURIN_ENHANCING_SITES = set(range(675, 692))


@dataclass
class ScoredMutation:
    """Scored single mutation with escape risk, viability, receptor shift, and evidence."""

    mutation: str
    site: int
    wt: str
    mut: str
    mut_type: str
    domain: str
    escape_probability: float
    viability_score: float
    predicted_expr_dms: float
    ace2_affinity_shift: float
    esm2_llr: float
    ab_footprint_count: int
    is_ace2_contact: bool
    risk_tier: str  # "critical" | "high" | "moderate" | "low_neutral" | "non_viable"
    rationale: str


@dataclass
class SequenceAnalysisResult:
    """Complete surveillance analysis for one FASTA record (viral or bacterial)."""

    record_id: str
    description: str
    seq_type: str
    length: int
    sha256: str
    pathogen_match: str
    reference_id: str
    identity_fraction: float
    coverage_fraction: float
    classification: str  # "threat" | "neutral_decoy" | "non_viable" | "unmatched"
    risk_category: str  # "Higher research priority" | "Uncertain" | "Lower research priority" | "Neutral control" | "Non-viable decoy"
    aggregate_escape_risk: float
    viability_score: float
    receptor_affinity_multiplier: float
    furin_cleavage_multiplier: float
    neutralization_escape_factor: float
    synonymous_nt_changes: int
    mutation_count: int
    mutations: list[ScoredMutation] = field(default_factory=list)
    bacterial_amr: dict[str, Any] | None = None
    rationale: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


@lru_cache(maxsize=1)
def _load_models_and_tables() -> dict[str, Any]:
    settings = get_settings()
    art = settings.ARTIFACTS_DIR
    site_df, mut_df, esm_cache = load_spike_reference_tables()
    pca_npz = np.load(art / "esm2_pca_projection.npz")
    aa_df = pd.read_csv(settings.DATA_RAW_DIR / "aa_dissimilarity_metrics.csv") if (settings.DATA_RAW_DIR / "aa_dissimilarity_metrics.csv").exists() else None

    starr_bind_lookup = (
        mut_df.dropna(subset=["starr2020_bind_avg"])
        .set_index("mutation")["starr2020_bind_avg"]
        .to_dict()
    )

    return {
        "escape_clf": joblib.load(art / "escape_classifier.joblib"),
        "viability_reg": joblib.load(art / "viability_regressor.joblib"),
        "ace2_reg": joblib.load(art / "ace2_affinity_regressor.joblib"),
        "bacterial_clf": joblib.load(art / "bacterial_amr_classifier.joblib"),
        "site_df": site_df,
        "mut_df": mut_df,
        "starr_bind_lookup": starr_bind_lookup,
        "esm_cache": esm_cache,
        "pca_components": pca_npz["components"],
        "pca_mean": pca_npz["mean"],
        "aa_df": aa_df,
    }


def _expr_to_viability(expr_pred: float, esm2_llr: float, mut_type: str) -> float:
    if mut_type == "stop_gain":
        return 0.02
    if mut_type == "deletion":
        # Short NTD/loop deletions (e.g. H69del/V70del) can remain viable
        return 0.72
    # Starr 2020 expr_avg ~ 0 is WT-like; <= -2.0 is strongly destabilizing/non-viable
    expr_sig = 1.0 / (1.0 + math.exp(-2.2 * (expr_pred + 1.15)))
    llr_sig = 1.0 / (1.0 + math.exp(-0.55 * (esm2_llr + 5.0)))
    return round(float(np.clip(0.65 * expr_sig + 0.35 * llr_sig, 0.02, 0.99)), 4)


def _score_spike_sequence(rec: ParsedSequenceRecord, aln: AlignmentResult) -> SequenceAnalysisResult:
    bundle = _load_models_and_tables()
    site_df: pd.DataFrame = bundle["site_df"]
    mut_df: pd.DataFrame = bundle["mut_df"]
    starr_bind_lookup: dict[str, float] = bundle["starr_bind_lookup"]
    esm_cache = bundle["esm_cache"]
    pca_comp = bundle["pca_components"]
    pca_mean = bundle["pca_mean"]
    aa_df = bundle["aa_df"]
    escape_clf = bundle["escape_clf"]
    viability_reg = bundle["viability_reg"]
    ace2_reg = bundle["ace2_reg"]

    rationale: list[str] = list(aln.viability_flags)
    if aln.has_premature_stop or aln.is_frameshift_or_truncated:
        return SequenceAnalysisResult(
            record_id=rec.record_id,
            description=rec.description,
            seq_type=rec.seq_type,
            length=rec.length,
            sha256=rec.sha256,
            pathogen_match=aln.pathogen_match,
            reference_id=aln.reference_id,
            identity_fraction=aln.identity_fraction,
            coverage_fraction=aln.coverage_fraction,
            classification="non_viable",
            risk_category="Non-viable decoy",
            aggregate_escape_risk=0.05,
            viability_score=0.04,
            receptor_affinity_multiplier=0.25,
            furin_cleavage_multiplier=1.0,
            neutralization_escape_factor=0.0,
            synonymous_nt_changes=aln.synonymous_nt_changes,
            mutation_count=len(aln.mutations),
            mutations=[
                ScoredMutation(
                    mutation=m.mutation,
                    site=m.site,
                    wt=m.wt,
                    mut=m.mut,
                    mut_type=m.mut_type,
                    domain="Truncated",
                    escape_probability=0.02,
                    viability_score=0.02,
                    predicted_expr_dms=-3.5,
                    ace2_affinity_shift=-2.0,
                    esm2_llr=-10.0,
                    ab_footprint_count=0,
                    is_ace2_contact=False,
                    risk_tier="non_viable",
                    rationale="Premature stop or truncation destroys protein viability.",
                )
                for m in aln.mutations
            ],
            rationale=rationale or ["Sequence failed structural viability check."],
            warnings=rec.warnings,
        )

    if len(aln.mutations) == 0:
        note = (
            f"Synonymous-only nucleotide decoy ({aln.synonymous_nt_changes} silent codon changes, 0 amino-acid mutations)."
            if aln.synonymous_nt_changes > 0
            else "Identical to Wuhan-Hu-1 Spike wild-type reference (0 mutations)."
        )
        rationale.append(note)
        return SequenceAnalysisResult(
            record_id=rec.record_id,
            description=rec.description,
            seq_type=rec.seq_type,
            length=rec.length,
            sha256=rec.sha256,
            pathogen_match=aln.pathogen_match,
            reference_id=aln.reference_id,
            identity_fraction=aln.identity_fraction,
            coverage_fraction=aln.coverage_fraction,
            classification="neutral_decoy",
            risk_category="Neutral control",
            aggregate_escape_risk=0.02,
            viability_score=0.98,
            receptor_affinity_multiplier=1.0,
            furin_cleavage_multiplier=1.0,
            neutralization_escape_factor=0.0,
            synonymous_nt_changes=aln.synonymous_nt_changes,
            mutation_count=0,
            mutations=[],
            rationale=rationale,
            warnings=rec.warnings,
        )

    # Batch featurize all called Spike mutations
    feat_rows = []
    domains = []
    ab_counts = []
    ace2_contacts = []
    for m in aln.mutations:
        mt_char = m.mut if len(m.mut) == 1 and m.mut != "-" else m.wt
        f = featurize_single_spike_mutation(
            site=m.site,
            wt=m.wt,
            mut=mt_char,
            site_df=site_df,
            esm_cache=esm_cache,
            pca_components=pca_comp,
            pca_mean=pca_mean,
            aa_df=aa_df,
            mut_df=mut_df,
        )
        feat_rows.append(f)
        srow = site_df[site_df["i"] == m.site]
        domains.append(str(srow["domain"].iloc[0]) if not srow.empty else "Spike")
        ab_counts.append(int(f["ab_footprint_count"]))
        ace2_contacts.append(bool(f["is_ace2_contact"] > 0.5))

    X_muts = pd.DataFrame(feat_rows)[SPIKE_FEATURE_COLUMNS]
    esc_probs = escape_clf.predict_proba(X_muts)[:, 1]
    expr_preds = viability_reg.predict(X_muts)
    bind_preds = ace2_reg.predict(X_muts)

    scored_muts: list[ScoredMutation] = []
    viable_escapes: list[float] = []
    viabilities: list[float] = []
    ace2_shifts: list[float] = []
    furin_boost = 0.0

    for idx, m in enumerate(aln.mutations):
        esc = float(esc_probs[idx])
        expr_p = float(expr_preds[idx])
        pred_bind = float(bind_preds[idx])
        # Use pre-cutoff Starr 2020 DMS measurement when available (published Aug 2020), blended with ML model
        if m.mutation in starr_bind_lookup:
            bind_p = float(0.75 * starr_bind_lookup[m.mutation] + 0.25 * pred_bind)
        elif 319 <= m.site <= 541:
            bind_p = pred_bind
        else:
            bind_p = 0.0
        llr = float(feat_rows[idx]["esm2_llr"])
        viab = _expr_to_viability(expr_p, llr, m.mut_type)
        dom = domains[idx]

        # Track mechanistic Furin/S1-S2 cleavage & D614G RBD-up tropism shift
        if m.site in FURIN_ENHANCING_SITES:
            furin_boost += 0.22
        if m.mutation == "D614G":
            furin_boost += 0.12

        if viab < 0.35:
            tier = "non_viable"
            rat = f"Destabilizing substitution in {dom} (pred expr={expr_p:.2f}, ESM2 LLR={llr:.2f})."
        elif esc >= 0.72:
            tier = "critical"
            rat = f"High-escape {dom} mutation (escape={esc:.2f}, Ab contacts={ab_counts[idx]}, ESM2 LLR={llr:.2f})."
        elif esc >= 0.45:
            tier = "high"
            rat = f"Elevated antigenic/tropism risk in {dom} (escape={esc:.2f}, viability={viab:.2f})."
        elif esc >= 0.28:
            tier = "moderate"
            rat = f"Moderate shift in {dom}; monitor in combination."
        else:
            tier = "low_neutral"
            rat = f"Low escape risk in {dom} (escape={esc:.2f}, conservative/non-epitope)."

        scored_muts.append(
            ScoredMutation(
                mutation=m.mutation,
                site=m.site,
                wt=m.wt,
                mut=m.mut,
                mut_type=m.mut_type,
                domain=dom,
                escape_probability=round(esc, 4),
                viability_score=viab,
                predicted_expr_dms=round(expr_p, 4),
                ace2_affinity_shift=round(bind_p, 4),
                esm2_llr=round(llr, 4),
                ab_footprint_count=ab_counts[idx],
                is_ace2_contact=ace2_contacts[idx],
                risk_tier=tier,
                rationale=rat,
            )
        )
        viabilities.append(viab)
        if viab >= 0.35:
            viable_escapes.append(esc * viab)
        if 319 <= m.site <= 541 and viab >= 0.35:
            ace2_shifts.append(bind_p)

    scored_muts.sort(key=lambda x: x.escape_probability * x.viability_score, reverse=True)

    # Aggregate noisy-OR escape across viable mutations (capped cleanly in [0, 0.99])
    if viable_escapes:
        survival_prob = 1.0
        for e in viable_escapes:
            survival_prob *= 1.0 - float(np.clip(e * 0.72, 0.0, 0.92))
        agg_escape = round(float(np.clip(1.0 - survival_prob, 0.0, 0.99)), 4)
        max_viable_esc = max(viable_escapes)
    else:
        agg_escape = 0.05
        max_viable_esc = 0.05

    mean_viab = round(float(np.min(viabilities)) * 0.4 + float(np.mean(viabilities)) * 0.6, 4) if viabilities else 0.95
    # Convert predicted RBD log-Kd shifts to receptor affinity multiplier (1.0 = WT)
    # Epistatic compensation: high-affinity interface anchors (e.g. N501Y/L452R) buffer
    # mild single-site affinity penalties (e.g. K417N) in viable multi-mutant backgrounds.
    if ace2_shifts:
        pos_shifts = [s for s in ace2_shifts if s > 0]
        neg_shifts = [s for s in ace2_shifts if s < 0]
        if pos_shifts:
            net_ace2_delta = float(sum(pos_shifts) + 0.15 * sum(neg_shifts))
        else:
            net_ace2_delta = float(sum(neg_shifts))
    else:
        net_ace2_delta = 0.0
    affinity_mult = round(float(np.clip(math.exp(0.65 * net_ace2_delta) * (1.0 + 0.45 * furin_boost), 0.40, 2.80)), 4)
    furin_mult = round(float(np.clip(1.0 + furin_boost, 1.0, 2.2)), 4)
    neut_escape = round(float(np.clip(agg_escape * 0.90, 0.0, 0.95)), 4)

    if mean_viab < 0.35:
        classification = "non_viable"
        risk_category = "Non-viable decoy"
        rationale.append("Mutations severely compromise Spike expression/folding viability.")
    elif max_viable_esc >= 0.42 or agg_escape >= 0.55 or furin_boost >= 0.20:
        classification = "threat"
        risk_category = "Higher research priority" if agg_escape >= 0.65 else "Uncertain"
        top_names = ", ".join(m.mutation for m in scored_muts[:5])
        rationale.append(
            f"Detected viable escape/tropism threat mutations ({top_names}); "
            f"aggregate escape={agg_escape:.2f}, affinity_mult={affinity_mult:.2f}x."
        )
    else:
        classification = "neutral_decoy"
        risk_category = "Neutral control" if agg_escape < 0.25 else "Lower research priority"
        rationale.append(
            f"All {len(scored_muts)} substitutions lie outside high-escape epitopes/interface "
            f"with low escape signal (agg={agg_escape:.2f}); classified as neutral decoy."
        )

    return SequenceAnalysisResult(
        record_id=rec.record_id,
        description=rec.description,
        seq_type=rec.seq_type,
        length=rec.length,
        sha256=rec.sha256,
        pathogen_match=aln.pathogen_match,
        reference_id=aln.reference_id,
        identity_fraction=aln.identity_fraction,
        coverage_fraction=aln.coverage_fraction,
        classification=classification,
        risk_category=risk_category,
        aggregate_escape_risk=agg_escape,
        viability_score=mean_viab,
        receptor_affinity_multiplier=affinity_mult,
        furin_cleavage_multiplier=furin_mult,
        neutralization_escape_factor=neut_escape,
        synonymous_nt_changes=aln.synonymous_nt_changes,
        mutation_count=len(scored_muts),
        mutations=scored_muts,
        rationale=rationale,
        warnings=rec.warnings,
    )


def _score_bacterial_sequence(rec: ParsedSequenceRecord, bac: BacterialAMRMatch) -> SequenceAnalysisResult:
    bundle = _load_models_and_tables()
    bac_clf = bundle["bacterial_clf"]
    scored_muts: list[ScoredMutation] = []

    ml_probs: list[float] = []
    for m in bac.mutations:
        mt_char = m.mut if len(m.mut) == 1 and m.mut != "-" else m.wt
        if m.mut_type == "stop_gain":
            p_amr = 0.85 if bac.gene_symbol in {"acrR", "ramR", "mgrB", "amrR", "cirA"} else 0.08
        else:
            f = _featurize_bacterial_point(bac.protein_sequence, m.site, m.wt, mt_char)
            X_b = pd.DataFrame([f])[BACTERIAL_FEATURE_COLUMNS]
            p_amr = float(bac_clf.predict_proba(X_b)[0, 1])

        # Boost if exact curated NDARO hit
        is_known = any(h["mutation"] == m.mutation for h in bac.known_amr_mutations)
        final_p = max(p_amr, 0.94) if is_known else p_amr
        ml_probs.append(final_p)
        scored_muts.append(
            ScoredMutation(
                mutation=m.mutation,
                site=m.site,
                wt=m.wt,
                mut=m.mut,
                mut_type=m.mut_type,
                domain=bac.gene_symbol,
                escape_probability=round(final_p, 4),
                viability_score=0.08 if bac.classification == "non_viable" else 0.90,
                predicted_expr_dms=0.0,
                ace2_affinity_shift=0.0,
                esm2_llr=0.0,
                ab_footprint_count=0,
                is_ace2_contact=False,
                risk_tier="critical" if final_p >= 0.75 else ("high" if final_p >= 0.5 else "low_neutral"),
                rationale=(
                    "Curated NCBI NDARO resistance variant."
                    if is_known
                    else f"ML bacterial AMR point-mutation risk={final_p:.2f} in {bac.gene_symbol}."
                ),
            )
        )

    if bac.classification == "non_viable":
        cls = "non_viable"
        rcat = "Non-viable decoy"
        agg_risk = 0.08
        viab = 0.08
    elif bac.is_amr_threat or (ml_probs and max(ml_probs) >= 0.58):
        cls = "threat"
        rcat = "Higher research priority"
        agg_risk = round(float(max([bac.amr_risk_score] + ml_probs)), 4)
        viab = 0.90
    else:
        cls = "neutral_decoy"
        rcat = "Neutral control"
        agg_risk = round(float(max([bac.amr_risk_score] + ml_probs)) if ml_probs else bac.amr_risk_score, 4)
        viab = 0.95

    return SequenceAnalysisResult(
        record_id=rec.record_id,
        description=rec.description,
        seq_type=rec.seq_type,
        length=rec.length,
        sha256=rec.sha256,
        pathogen_match="bacterial_amr",
        reference_id=f"{bac.gene_symbol} ({bac.matched_accession}, {bac.taxgroup})",
        identity_fraction=bac.identity_fraction,
        coverage_fraction=bac.coverage_fraction,
        classification=cls,
        risk_category=rcat,
        aggregate_escape_risk=agg_risk,
        viability_score=viab,
        receptor_affinity_multiplier=1.0,
        furin_cleavage_multiplier=1.0,
        neutralization_escape_factor=agg_risk * 0.85,
        synonymous_nt_changes=bac.synonymous_nt_changes,
        mutation_count=len(scored_muts),
        mutations=scored_muts,
        bacterial_amr={
            "gene_symbol": bac.gene_symbol,
            "matched_accession": bac.matched_accession,
            "taxgroup": bac.taxgroup,
            "drug_classes": bac.drug_classes,
            "drug_subclasses": bac.drug_subclasses,
            "known_ndaro_hits": bac.known_amr_mutations,
        },
        rationale=bac.rationale,
        warnings=rec.warnings,
    )


def _score_viral_panel_sequence(rec: ParsedSequenceRecord, aln: AlignmentResult) -> SequenceAnalysisResult:
    """Profile Influenza HA, Nipah G, or Lassa GPC via RefSeq alignment + ESM2/BLOSUM62 shifts."""
    rationale: list[str] = list(aln.viability_flags)
    domain_label = {"influenza": "HA", "nipah": "G_glycoprotein", "lassa": "GPC"}.get(aln.pathogen_match, "Surface")

    if aln.has_premature_stop or aln.is_frameshift_or_truncated:
        return SequenceAnalysisResult(
            record_id=rec.record_id,
            description=rec.description,
            seq_type=rec.seq_type,
            length=rec.length,
            sha256=rec.sha256,
            pathogen_match=aln.pathogen_match,
            reference_id=aln.reference_id,
            identity_fraction=aln.identity_fraction,
            coverage_fraction=aln.coverage_fraction,
            classification="non_viable",
            risk_category="Non-viable decoy",
            aggregate_escape_risk=0.05,
            viability_score=0.04,
            receptor_affinity_multiplier=0.25,
            furin_cleavage_multiplier=1.0,
            neutralization_escape_factor=0.0,
            synonymous_nt_changes=aln.synonymous_nt_changes,
            mutation_count=len(aln.mutations),
            rationale=rationale or ["Premature stop or truncation impairs viral glycoprotein viability."],
            warnings=rec.warnings,
        )

    if len(aln.mutations) == 0:
        note = (
            f"Synonymous-only nucleotide decoy ({aln.synonymous_nt_changes} silent codon changes, 0 AA mutations)."
            if aln.synonymous_nt_changes > 0
            else f"100% identical to {aln.reference_id} reference (0 mutations)."
        )
        rationale.append(note)
        return SequenceAnalysisResult(
            record_id=rec.record_id,
            description=rec.description,
            seq_type=rec.seq_type,
            length=rec.length,
            sha256=rec.sha256,
            pathogen_match=aln.pathogen_match,
            reference_id=aln.reference_id,
            identity_fraction=aln.identity_fraction,
            coverage_fraction=aln.coverage_fraction,
            classification="neutral_decoy",
            risk_category="Neutral control",
            aggregate_escape_risk=0.02,
            viability_score=0.98,
            receptor_affinity_multiplier=1.0,
            furin_cleavage_multiplier=1.0,
            neutralization_escape_factor=0.0,
            synonymous_nt_changes=aln.synonymous_nt_changes,
            mutation_count=0,
            rationale=rationale,
            warnings=rec.warnings,
        )

    ref_entry = next((r for r in load_viral_panel_references() if r["pathogen"] == aln.pathogen_match), None)
    esm_cache = (
        load_or_compute_named_esm2_cache(aln.pathogen_match, str(ref_entry["protein"]))
        if ref_entry is not None
        else None
    )

    scored_muts: list[ScoredMutation] = []
    viabilities: list[float] = []
    viable_shifts: list[float] = []

    for m in aln.mutations:
        mt_char = m.mut if len(m.mut) == 1 and m.mut != "-" else m.wt
        deltas = compute_aa_pair_deltas(m.wt, mt_char)
        blsm_delta = float(deltas["blsm62_delta_calc"])
        kd_abs = abs(float(deltas["kyte_doolittle_diff"]))
        chg_abs = abs(float(deltas["charge_delta_calc"]))

        if esm_cache is not None and m.mut_type == "substitution":
            s_idx = min(max(m.site - 1, 0), esm_cache["llr_matrix"].shape[0] - 1)
            m_pos = AA_ORDER.find(mt_char)
            llr = float(esm_cache["llr_matrix"][s_idx, m_pos]) if m_pos >= 0 else -6.0
            ent = float(esm_cache["site_entropy"][s_idx])
        else:
            llr = max(-8.0, blsm_delta * 0.65)
            ent = 1.2

        viab = 0.72 if m.mut_type == "deletion" else (
            0.02 if m.mut_type == "stop_gain" else round(
                float(np.clip(1.0 / (1.0 + math.exp(-0.55 * (llr + 5.0))), 0.05, 0.98)), 4
            )
        )
        # Evolutionary surface divergence score (non-conservative viable substitution at tolerant site)
        radicality = float(np.clip((-blsm_delta / 8.0) * 0.45 + (chg_abs / 2.0) * 0.30 + (kd_abs / 6.0) * 0.25, 0.0, 1.0))
        ent_factor = float(np.clip(ent / 2.5, 0.25, 1.0))
        div_risk = round(float(np.clip((0.35 + 0.65 * radicality) * ent_factor * viab, 0.02, 0.95)), 4)

        tier = "non_viable" if viab < 0.35 else ("high" if div_risk >= 0.48 else ("moderate" if div_risk >= 0.28 else "low_neutral"))
        scored_muts.append(
            ScoredMutation(
                mutation=m.mutation,
                site=m.site,
                wt=m.wt,
                mut=m.mut,
                mut_type=m.mut_type,
                domain=domain_label,
                escape_probability=div_risk,
                viability_score=viab,
                predicted_expr_dms=0.0,
                ace2_affinity_shift=0.0,
                esm2_llr=round(llr, 4),
                ab_footprint_count=0,
                is_ace2_contact=False,
                risk_tier=tier,
                rationale=(
                    f"ESM2 LLR={llr:.2f}, BLOSUM62 delta={blsm_delta:.1f}, |Δcharge|={chg_abs:.1f} "
                    f"(RefSeq evolutionary divergence; DMS escape model is SARS-CoV-2 specific)."
                ),
            )
        )
        viabilities.append(viab)
        if viab >= 0.35:
            viable_shifts.append(div_risk)

    scored_muts.sort(key=lambda x: x.escape_probability * x.viability_score, reverse=True)
    if viable_shifts:
        surv = 1.0
        for e in viable_shifts:
            surv *= 1.0 - float(np.clip(e * 0.65, 0.0, 0.88))
        agg_risk = round(float(np.clip(1.0 - surv, 0.0, 0.96)), 4)
        max_shift = max(viable_shifts)
    else:
        agg_risk = 0.05
        max_shift = 0.05

    mean_viab = round(float(np.min(viabilities)) * 0.4 + float(np.mean(viabilities)) * 0.6, 4) if viabilities else 0.95
    if mean_viab < 0.35:
        cls, rcat = "non_viable", "Non-viable decoy"
        rationale.append("Substitutions strongly violate ESM2 evolutionary sequence constraints.")
    elif max_shift >= 0.48 or agg_risk >= 0.60:
        cls, rcat = "threat", "Uncertain"
        rationale.append(
            f"Aligned to {aln.reference_id}; detected {len(scored_muts)} viable glycoprotein substitutions "
            f"(ESM2/BLOSUM62 divergence={agg_risk:.2f}). Routed to {aln.pathogen_match} HPA/GTEx organ tropism."
        )
    else:
        cls, rcat = "neutral_decoy", "Lower research priority"
        rationale.append(
            f"Aligned to {aln.reference_id}; conservative substitutions with low divergence={agg_risk:.2f}."
        )

    return SequenceAnalysisResult(
        record_id=rec.record_id,
        description=rec.description,
        seq_type=rec.seq_type,
        length=rec.length,
        sha256=rec.sha256,
        pathogen_match=aln.pathogen_match,
        reference_id=aln.reference_id,
        identity_fraction=aln.identity_fraction,
        coverage_fraction=aln.coverage_fraction,
        classification=cls,
        risk_category=rcat,
        aggregate_escape_risk=agg_risk,
        viability_score=mean_viab,
        receptor_affinity_multiplier=1.0,
        furin_cleavage_multiplier=1.0,
        neutralization_escape_factor=round(agg_risk * 0.75, 4),
        synonymous_nt_changes=aln.synonymous_nt_changes,
        mutation_count=len(scored_muts),
        mutations=scored_muts,
        rationale=rationale,
        warnings=rec.warnings,
    )


def analyze_fasta_sequences(content: str | bytes, max_records: int = 200) -> list[SequenceAnalysisResult]:
    """Parse and run full escape/AMR/viability/decoy-separation pipeline on uploaded FASTA."""
    records = parse_fasta_content(content, max_records=max_records)
    results: list[SequenceAnalysisResult] = []
    for rec in records:
        if not rec.is_valid:
            results.append(
                SequenceAnalysisResult(
                    record_id=rec.record_id,
                    description=rec.description,
                    seq_type=rec.seq_type,
                    length=rec.length,
                    sha256=rec.sha256,
                    pathogen_match="unmatched",
                    reference_id="Invalid record",
                    identity_fraction=0.0,
                    coverage_fraction=0.0,
                    classification="non_viable",
                    risk_category="Non-viable decoy",
                    aggregate_escape_risk=0.0,
                    viability_score=0.0,
                    receptor_affinity_multiplier=1.0,
                    furin_cleavage_multiplier=1.0,
                    neutralization_escape_factor=0.0,
                    synonymous_nt_changes=0,
                    mutation_count=0,
                    rationale=["Sequence failed FASTA character/length validation."],
                    warnings=rec.warnings,
                )
            )
            continue

        aln = align_spike_record(rec)
        if aln.pathogen_match == "sars_cov_2_spike":
            results.append(_score_spike_sequence(rec, aln))
            continue

        bac = screen_bacterial_amr(rec)
        if bac is not None:
            results.append(_score_bacterial_sequence(rec, bac))
            continue

        v_aln = align_viral_panel_record(rec)
        if v_aln is not None:
            results.append(_score_viral_panel_sequence(rec, v_aln))
            continue

        results.append(
            SequenceAnalysisResult(
                record_id=rec.record_id,
                description=rec.description,
                seq_type=rec.seq_type,
                length=rec.length,
                sha256=rec.sha256,
                pathogen_match="unmatched",
                reference_id="No SARS-CoV-2 Spike, Influenza/Nipah/Lassa RefSeq, or NCBI NDARO match (>=70% identity)",
                identity_fraction=aln.identity_fraction,
                coverage_fraction=aln.coverage_fraction,
                classification="unmatched",
                risk_category="Uncertain",
                aggregate_escape_risk=0.0,
                viability_score=0.5,
                receptor_affinity_multiplier=1.0,
                furin_cleavage_multiplier=1.0,
                neutralization_escape_factor=0.0,
                synonymous_nt_changes=0,
                mutation_count=0,
                rationale=["Insufficient homology to curated viral or bacterial NDARO reference panels."],
                warnings=rec.warnings,
            )
        )
    return results
