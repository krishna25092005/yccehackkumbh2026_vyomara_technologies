"""NCBI NDARO bacterial AMR alignment, point-mutation detection, and drug-class screening."""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any

import pandas as pd
from Bio import SeqIO

from app.bio.alignment import CalledMutation, call_protein_mutations
from app.bio.fasta_parser import ParsedSequenceRecord, translate_cds_best_frame
from app.core.config import get_settings


@dataclass
class BacterialAMRMatch:
    """Bacterial AMR homology and mutation screening result."""

    record_id: str
    matched_accession: str
    gene_symbol: str
    taxgroup: str
    identity_fraction: float
    coverage_fraction: float
    protein_sequence: str
    mutations: list[CalledMutation] = field(default_factory=list)
    known_amr_mutations: list[dict[str, Any]] = field(default_factory=list)
    drug_classes: list[str] = field(default_factory=list)
    drug_subclasses: list[str] = field(default_factory=list)
    synonymous_nt_changes: int = 0
    has_premature_stop: bool = False
    is_amr_threat: bool = False
    amr_risk_score: float = 0.0
    classification: str = "neutral_decoy"  # "amr_threat" | "susceptible_wildtype" | "neutral_decoy" | "non_viable"
    rationale: list[str] = field(default_factory=list)


@lru_cache(maxsize=1)
def _load_ndaro_references() -> tuple[list[dict[str, Any]], pd.DataFrame, pd.DataFrame]:
    settings = get_settings()
    sus_fa = settings.DATA_CURATED_DIR / "ndaro_susceptible_proteins.fasta"
    mut_csv = settings.DATA_CURATED_DIR / "ndaro_amr_mutations.csv"
    sus_csv = settings.DATA_CURATED_DIR / "ndaro_susceptible_metadata.csv"

    refs: list[dict[str, Any]] = []
    for rec in SeqIO.parse(str(sus_fa), "fasta"):
        parts = rec.id.split("|")
        acc = parts[0]
        gene = parts[3] if len(parts) > 3 else rec.id
        seq = str(rec.seq).rstrip("*").upper()
        kmers = {seq[i : i + 5] for i in range(max(len(seq) - 4, 0))}
        refs.append(
            {
                "accession": acc,
                "gene_symbol": gene,
                "description": rec.description,
                "sequence": seq,
                "kmers5": kmers,
            }
        )

    df_mut = pd.read_csv(mut_csv)
    df_sus = pd.read_csv(sus_csv)
    return refs, df_mut, df_sus


def screen_bacterial_amr(rec: ParsedSequenceRecord) -> BacterialAMRMatch | None:
    """Match a FASTA record against NCBI NDARO susceptible references and known AMR mutations."""
    refs, df_mut, df_sus = _load_ndaro_references()
    has_stop = False
    if rec.seq_type == "nucleotide":
        prot_seq, _, internal_stops = translate_cds_best_frame(rec.clean_sequence)
        has_stop = internal_stops > 0
    else:
        prot_seq = rec.clean_sequence.rstrip("*")
        has_stop = "*" in prot_seq

    if len(prot_seq) < 20:
        return None

    q_kmers = {prot_seq[i : i + 5] for i in range(max(len(prot_seq) - 4, 0))}
    if not q_kmers:
        return None

    # Fast 5-mer Jaccard prefilter to select top 3 candidate NDARO reference genes
    scored = []
    for ref in refs:
        inter = len(q_kmers & ref["kmers5"])
        if inter > 0:
            union = len(q_kmers | ref["kmers5"])
            scored.append((inter / max(union, 1), ref))
    scored.sort(key=lambda x: x[0], reverse=True)
    if not scored:
        return None

    best_identity = -1.0
    best_cov = 0.0
    best_muts: list[CalledMutation] = []
    best_ref: dict[str, Any] | None = None

    for _, candidate in scored[:3]:
        muts, ident, cov = call_protein_mutations(prot_seq, candidate["sequence"])
        if ident > best_identity:
            best_identity = ident
            best_cov = cov
            best_muts = muts
            best_ref = candidate

    if best_ref is None or best_identity < 0.70:
        return None

    acc = best_ref["accession"]
    sus_rows = df_sus[df_sus["accession_version"] == acc]
    taxgroup = str(sus_rows["taxgroup"].iloc[0]) if not sus_rows.empty else "Bacteria"
    default_class = str(sus_rows["class"].iloc[0]) if not sus_rows.empty else "MULTIDRUG"
    default_subclass = str(sus_rows["subclass"].iloc[0]) if not sus_rows.empty else "UNKNOWN"

    acc_muts = df_mut[df_mut["accession_version"] == acc]
    known_hits: list[dict[str, Any]] = []
    classes: set[str] = set()
    subclasses: set[str] = set()
    rationale: list[str] = []

    for m in best_muts:
        # Match by site + standard symbol ending (e.g. soxS_A12S ends with _A12S) or exact site
        exact_hits = acc_muts[
            acc_muts["standard_mutation_symbol"].astype(str).str.endswith(f"_{m.mutation}")
        ]
        if not exact_hits.empty:
            for row in exact_hits.itertuples(index=False):
                known_hits.append(
                    {
                        "mutation": m.mutation,
                        "ndaro_symbol": row.standard_mutation_symbol,
                        "class": row.class_ if hasattr(row, "class_") else row._5,
                        "subclass": row.subclass,
                        "evidence": "NCBI NDARO AMRProt-mutation curated match",
                    }
                )
                classes.add(str(row._5))
                subclasses.add(str(row.subclass))
        else:
            site_hits = acc_muts[acc_muts["mutation_position"] == m.site]
            if not site_hits.empty:
                for row in site_hits.itertuples(index=False):
                    known_hits.append(
                        {
                            "mutation": m.mutation,
                            "ndaro_symbol": row.standard_mutation_symbol,
                            "class": str(row._5),
                            "subclass": str(row.subclass),
                            "evidence": f"Same resistance-determining position {m.site} in NCBI NDARO",
                        }
                    )
                    classes.add(str(row._5))
                    subclasses.add(str(row.subclass))

    if has_stop or any(m.mut_type == "stop_gain" for m in best_muts):
        # Note: in efflux repressors (acrR/ramR/mgrB), loss-of-function truncation can confer resistance,
        # whereas in essential enzymes it impairs viability; flag clearly!
        if best_ref["gene_symbol"] in {"acrR", "ramR", "mgrB", "amrR", "cirA"}:
            risk = 0.78
            classification = "amr_threat"
            classes.add(default_class)
            subclasses.add(default_subclass)
            rationale.append(
                f"Loss-of-function truncation in negative regulator/porin '{best_ref['gene_symbol']}' "
                f"(known {default_class} derepression mechanism in NDARO)"
            )
        else:
            risk = 0.10
            classification = "non_viable"
            rationale.append("Premature stop codon in essential bacterial target impairs viability.")
    elif known_hits:
        risk = 0.94
        classification = "amr_threat"
        rationale.append(
            f"Matched {len(known_hits)} curated NCBI NDARO AMR mutation(s) in {best_ref['gene_symbol']} ({taxgroup})."
        )
    elif len(best_muts) == 0:
        risk = 0.03
        classification = "susceptible_wildtype"
        rationale.append(
            f"100% identical to susceptible wild-type reference {best_ref['gene_symbol']} ({acc}); zero resistance variants."
        )
    else:
        # Unseen bacterial point mutation: evaluate proximity to known NDARO resistance positions
        known_sites = acc_muts["mutation_position"].tolist()
        min_dist = min((abs(m.site - s) for m in best_muts for s in known_sites), default=999)
        if min_dist <= 3:
            risk = 0.68
            classification = "amr_threat"
            classes.add(default_class)
            subclasses.add(default_subclass)
            rationale.append(
                f"Missense substitution within {min_dist} residues of curated NDARO AMR hotspot in {best_ref['gene_symbol']}."
            )
        else:
            risk = 0.16
            classification = "neutral_decoy"
            rationale.append(
                f"Conservative/distant variant outside known NDARO resistance-determining sites in {best_ref['gene_symbol']}."
            )

    return BacterialAMRMatch(
        record_id=rec.record_id,
        matched_accession=acc,
        gene_symbol=best_ref["gene_symbol"],
        taxgroup=taxgroup,
        identity_fraction=best_identity,
        coverage_fraction=best_cov,
        protein_sequence=prot_seq,
        mutations=best_muts,
        known_amr_mutations=known_hits,
        drug_classes=sorted(classes) if classes else [default_class],
        drug_subclasses=sorted(subclasses) if subclasses else [default_subclass],
        has_premature_stop=has_stop,
        is_amr_threat=(classification == "amr_threat"),
        amr_risk_score=round(risk, 4),
        classification=classification,
        rationale=rationale,
    )
