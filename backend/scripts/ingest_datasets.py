"""Download, validate, and curate public bioinformatics datasets for PATHOSCOPE (MED-02).

Sources:
1. NCBI Nucleotide (NC_045512.2 Wuhan-Hu-1 SARS-CoV-2 reference genome & Spike CDS)
2. RCSB PDB (6M0J RBD-ACE2 complex, 6VXX Spike trimer)
3. OATML-Markslab/EVEscape (full_spike_evescape, GISAID monthly counts, Starr2020 DMS,
   Bloom Lab strain-aggregated DMS, antibody footprints, AA dissimilarity metrics,
   Beguir et al. 2023 lineage neutralization)
4. jbloomlab/SARS2-RBD-escape-calc (escape.csv)
5. Human Protein Atlas (rna_tissue_consensus.tsv.zip, rna_tissue_gtex.tsv.zip, normal_ihc_data.tsv.zip)
6. NCBI NDARO AMRFinderPlus (ReferenceGeneCatalog.txt, AMRProt-mutation.tsv,
   AMRProt-susceptible.tsv, AMRProt-susceptible.fa, allele_counts_by_year/)
"""

from __future__ import annotations

import argparse
import hashlib
import json
import ssl
import urllib.request
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import certifi
import numpy as np
import pandas as pd
from Bio import SeqIO
from Bio.PDB import PDBParser
from Bio.Seq import Seq
from Bio.SeqRecord import SeqRecord

from app.core.config import get_settings
from app.core.logging import configure_logging, get_logger

logger = get_logger("scripts.ingest_datasets")

DATASET_URLS: dict[str, str] = {
    "ncbi_wuhan_hu1_fasta": (
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"
        "?db=nuccore&id=NC_045512.2&rettype=fasta&retmode=text"
    ),
    "pdb_6M0J": "https://files.rcsb.org/download/6M0J.pdb",
    "pdb_6VXX": "https://files.rcsb.org/download/6VXX.pdb",
    "evescape_full_spike": (
        "https://raw.githubusercontent.com/OATML-Markslab/EVEscape/main/"
        "results/summaries_with_scores/full_spike_evescape.csv"
    ),
    "evescape_gisaid_monthly": (
        "https://raw.githubusercontent.com/OATML-Markslab/EVEscape/main/"
        "data/gisaid/single_mutant_count_by_month.csv"
    ),
    "starr2020_rbd_dms": (
        "https://raw.githubusercontent.com/OATML-Markslab/EVEscape/main/"
        "data/experiments/starr2020/Starr2020_rbd_bind_expr.csv"
    ),
    "bloom_rbd_escape_strains": (
        "https://raw.githubusercontent.com/OATML-Markslab/EVEscape/main/"
        "data/experiments/bloom_rbd_escape/aggregate_raw_data_strains.csv"
    ),
    "sars2_antibody_footprints": (
        "https://raw.githubusercontent.com/OATML-Markslab/EVEscape/main/"
        "data/antibody_footprints/sars2_spike_antibody_footprints.csv"
    ),
    "aa_dissimilarity_metrics": (
        "https://raw.githubusercontent.com/OATML-Markslab/EVEscape/main/"
        "data/aa_properties/dissimilarity_metrics.csv"
    ),
    "biontech_voc_neutralization": (
        "https://raw.githubusercontent.com/OATML-Markslab/EVEscape/main/"
        "data/experiments/neutralization/Beguir_etal_2023_BioNtech_TableS5.csv"
    ),
    "bloom_escape_calc": (
        "https://raw.githubusercontent.com/jbloomlab/SARS2-RBD-escape-calc/main/"
        "results/escape.csv"
    ),
    "hpa_rna_consensus_zip": "https://www.proteinatlas.org/download/tsv/rna_tissue_consensus.tsv.zip",
    "hpa_rna_gtex_zip": "https://www.proteinatlas.org/download/tsv/rna_tissue_gtex.tsv.zip",
    "hpa_normal_ihc_zip": "https://www.proteinatlas.org/download/tsv/normal_ihc_data.tsv.zip",
    "ndaro_gene_catalog": (
        "https://ftp.ncbi.nlm.nih.gov/pathogen/Antimicrobial_resistance/"
        "AMRFinderPlus/database/latest/ReferenceGeneCatalog.txt"
    ),
    "ndaro_amr_mutations": (
        "https://ftp.ncbi.nlm.nih.gov/pathogen/Antimicrobial_resistance/"
        "AMRFinderPlus/database/latest/AMRProt-mutation.tsv"
    ),
    "ndaro_susceptible_tsv": (
        "https://ftp.ncbi.nlm.nih.gov/pathogen/Antimicrobial_resistance/"
        "AMRFinderPlus/database/latest/AMRProt-susceptible.tsv"
    ),
    "ndaro_susceptible_fa": (
        "https://ftp.ncbi.nlm.nih.gov/pathogen/Antimicrobial_resistance/"
        "AMRFinderPlus/database/latest/AMRProt-susceptible.fa"
    ),
    "ndaro_counts_bla": (
        "https://ftp.ncbi.nlm.nih.gov/pathogen/Antimicrobial_resistance/"
        "AMRFinderPlus/database/latest/allele_counts_by_year/bla.tsv"
    ),
    "ndaro_counts_mcr": (
        "https://ftp.ncbi.nlm.nih.gov/pathogen/Antimicrobial_resistance/"
        "AMRFinderPlus/database/latest/allele_counts_by_year/mcr.tsv"
    ),
    "ndaro_counts_qnr": (
        "https://ftp.ncbi.nlm.nih.gov/pathogen/Antimicrobial_resistance/"
        "AMRFinderPlus/database/latest/allele_counts_by_year/qnr.tsv"
    ),
    "influenza_ha_prot": (
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"
        "?db=protein&id=YP_009118626.1&rettype=fasta&retmode=text"
    ),
    "influenza_ha_cds": (
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"
        "?db=protein&id=YP_009118626.1&rettype=fasta_cds_na&retmode=text"
    ),
    "nipah_g_prot": (
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"
        "?db=protein&id=NP_112027.1&rettype=fasta&retmode=text"
    ),
    "nipah_g_cds": (
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"
        "?db=protein&id=NP_112027.1&rettype=fasta_cds_na&retmode=text"
    ),
    "lassa_gpc_prot": (
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"
        "?db=protein&id=NP_694870.1&rettype=fasta&retmode=text"
    ),
    "lassa_gpc_cds": (
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"
        "?db=protein&id=NP_694870.1&rettype=fasta_cds_na&retmode=text"
    ),
}

TARGET_RECEPTORS: list[str] = [
    "ACE2",
    "TMPRSS2",
    "FURIN",
    "NRP1",
    "DPP4",
    "BSG",
    "ANPEP",
    "CTSL",
    "CTSB",
    "SLC6A19",
    "ST6GAL1",
    "ST3GAL4",
    "EFNB2",
    "EFNB3",
    "DAG1",
    "LAMP1",
    "CD4",
    "CCR5",
    "CXCR4",
]

# Exact tissue mappings across HPA RNA consensus, GTEx RNA, and HPA Normal IHC protein tables.
ORGAN_TISSUE_MAP: dict[str, dict[str, list[str]]] = {
    "nasal": {
        "hpa_rna": ["salivary gland", "tonsil", "tongue", "esophagus"],
        "gtex_rna": ["salivary gland", "esophagus"],
        "hpa_ihc": ["Nasopharynx", "Bronchus", "Oral mucosa"],
    },
    "lung": {
        "hpa_rna": ["lung"],
        "gtex_rna": ["lung"],
        "hpa_ihc": ["Lung", "Bronchus"],
    },
    "gut": {
        "hpa_rna": ["small intestine", "colon", "duodenum", "rectum"],
        "gtex_rna": ["intestine"],
        "hpa_ihc": ["Duodenum", "Small intestine", "Colon", "Rectum"],
    },
    "cns": {
        "hpa_rna": [
            "cerebral cortex",
            "hippocampal formation",
            "cerebellum",
            "amygdala",
            "basal ganglia",
            "hypothalamus",
            "midbrain",
            "choroid plexus",
            "spinal cord",
        ],
        "gtex_rna": ["brain"],
        "hpa_ihc": ["Cerebral cortex", "Hippocampus", "Cerebellum", "Choroid plexus"],
    },
    "liver": {
        "hpa_rna": ["liver"],
        "gtex_rna": ["liver"],
        "hpa_ihc": ["Liver"],
    },
}

IHC_LEVEL_TO_SCORE: dict[str, float] = {
    "High": 3.0,
    "Medium": 2.0,
    "Low": 1.0,
    "Not detected": 0.0,
}

# Canonical Spike mutations observed in Omicron BA.1 / BA.2 / BA.5 (post-cutoff >= 2021-11)
CANONICAL_OMICRON_SPIKE_MUTATIONS: set[str] = {
    "T19I", "A67V", "T95I", "G142D", "V213G",
    "G339D", "G339H", "S371L", "S371F", "S373P", "S375F", "T376A",
    "D405N", "R408S", "K417N", "N440K", "G446S", "L452R", "S477N",
    "T478K", "E484A", "F486V", "Q493R", "G496S", "Q498R", "N501Y",
    "Y505H", "T547K", "D614G", "H655Y", "N679K", "P681H", "N764K",
    "D796Y", "N856K", "Q954H", "N969K", "L981F",
}


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _download_file(url: str, dest: Path, force: bool = False) -> Path:
    if dest.exists() and dest.stat().st_size > 0 and not force:
        logger.info("Using cached %s", dest.name)
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    logger.info("Downloading %s -> %s", url, dest.name)
    ctx = ssl.create_default_context(cafile=certifi.where())
    req = urllib.request.Request(url, headers={"User-Agent": "PATHOSCOPE-MED02/1.0"})
    with urllib.request.urlopen(req, context=ctx, timeout=90) as resp:
        data = resp.read()
    dest.write_bytes(data)
    logger.info("Saved %s (%.1f KB)", dest.name, len(data) / 1024.0)
    return dest


def _spike_domain(site: int) -> str:
    if site <= 13:
        return "Signal"
    if 14 <= site <= 305:
        return "NTD"
    if 319 <= site <= 437:
        return "RBD_Core"
    if 438 <= site <= 506:
        return "RBM"
    if 507 <= site <= 541:
        return "RBD_Cterm"
    if 542 <= site <= 680:
        return "SD1_SD2"
    if 681 <= site <= 690:
        return "Furin_S1S2"
    if 788 <= site <= 806:
        return "FP"
    if 912 <= site <= 984:
        return "HR1"
    if 1163 <= site <= 1213:
        return "HR2"
    if 1214 <= site <= 1273:
        return "TM_CT"
    return "S2_Linker"


def _compute_6m0j_ace2_distances(pdb_path: Path) -> dict[int, float]:
    """Compute minimum heavy-atom distance (Angstroms) from RBD chain E residues to ACE2 chain A."""
    parser = PDBParser(QUIET=True)
    structure = parser.get_structure("6M0J", str(pdb_path))
    model = structure[0]
    ace2_atoms = [
        atom.get_coord()
        for res in model["A"]
        if res.id[0] == " "
        for atom in res.get_atoms()
    ]
    ace2_coords = np.asarray(ace2_atoms, dtype=np.float32)

    distances: dict[int, float] = {}
    for res in model["E"]:
        if res.id[0] != " ":
            continue
        res_seq = int(res.id[1])
        rbd_coords = np.asarray([atom.get_coord() for atom in res.get_atoms()], dtype=np.float32)
        if rbd_coords.size == 0:
            continue
        # Pairwise Euclidean distance between residue heavy atoms and ACE2 heavy atoms
        diffs = rbd_coords[:, None, :] - ace2_coords[None, :, :]
        min_dist = float(np.sqrt((diffs ** 2).sum(axis=-1)).min())
        distances[res_seq] = round(min_dist, 3)
    return distances


def _curate_wuhan_reference(raw_dir: Path, curated_dir: Path) -> tuple[str, str]:
    genome_raw = raw_dir / "NC_045512.2.fasta"
    records = list(SeqIO.parse(str(genome_raw), "fasta"))
    if not records:
        raise ValueError("Failed to parse NC_045512.2 FASTA")
    genome_seq = str(records[0].seq).upper()

    # Wuhan-Hu-1 Spike CDS coordinates (1-based inclusive): 21563..25384
    spike_cds = genome_seq[21562:25384]
    spike_prot = str(Seq(spike_cds).translate(to_stop=True))
    if len(spike_prot) != 1273:
        raise ValueError(f"Expected 1273 aa Wuhan-Hu-1 Spike, got {len(spike_prot)}")

    SeqIO.write(
        [SeqRecord(Seq(genome_seq), id="NC_045512.2", description="SARS-CoV-2 Wuhan-Hu-1 complete genome")],
        str(curated_dir / "wuhan_hu1_genome.fasta"),
        "fasta",
    )
    SeqIO.write(
        [SeqRecord(Seq(spike_cds), id="NC_045512.2_S_CDS", description="SARS-CoV-2 Spike CDS (21563..25384)")],
        str(curated_dir / "wuhan_hu1_spike_cds.fasta"),
        "fasta",
    )
    SeqIO.write(
        [SeqRecord(Seq(spike_prot), id="YP_009724390.1", description="SARS-CoV-2 Wuhan-Hu-1 Spike protein (1273 aa)")],
        str(curated_dir / "wuhan_hu1_spike_protein.fasta"),
        "fasta",
    )
    return spike_cds, spike_prot


def _curate_viral_panel_references(raw_dir: Path, curated_dir: Path) -> dict[str, dict[str, Any]]:
    """Curate NCBI RefSeq protein & CDS references for Influenza HA, Nipah G, and Lassa GPC."""
    ref_dir = curated_dir / "viral_references"
    ref_dir.mkdir(parents=True, exist_ok=True)
    panels = {
        "influenza": ("influenza_ha_prot.fasta", "influenza_ha_cds.fasta", "YP_009118626.1 (Influenza A H1N1 HA)"),
        "nipah": ("nipah_g_prot.fasta", "nipah_g_cds.fasta", "NP_112027.1 (Nipah virus G glycoprotein)"),
        "lassa": ("lassa_gpc_prot.fasta", "lassa_gpc_cds.fasta", "NP_694870.1 (Lassa virus GPC)"),
    }
    summary: dict[str, dict[str, Any]] = {}
    for pathogen, (prot_file, cds_file, desc) in panels.items():
        prot_rec = next(SeqIO.parse(str(raw_dir / prot_file), "fasta"))
        cds_rec = next(SeqIO.parse(str(raw_dir / cds_file), "fasta"))
        prot_seq = str(prot_rec.seq).rstrip("*").upper()
        cds_seq = str(cds_rec.seq).upper()
        SeqIO.write(
            [SeqRecord(Seq(prot_seq), id=prot_rec.id, description=desc)],
            str(ref_dir / f"{pathogen}_protein.fasta"),
            "fasta",
        )
        SeqIO.write(
            [SeqRecord(Seq(cds_seq), id=cds_rec.id, description=f"{desc} CDS")],
            str(ref_dir / f"{pathogen}_cds.fasta"),
            "fasta",
        )
        summary[pathogen] = {
            "accession": prot_rec.id,
            "protein_length": len(prot_seq),
            "cds_length": len(cds_seq),
        }
    return summary


def _curate_spike_and_temporal_data(
    raw_dir: Path,
    curated_dir: Path,
    spike_prot: str,
    cutoff_ym: str = "2021-10",
) -> dict[str, Any]:
    df_eve = pd.read_csv(raw_dir / "full_spike_evescape.csv")
    df_month = pd.read_csv(raw_dir / "single_mutant_count_by_month.csv")
    df_starr = pd.read_csv(raw_dir / "Starr2020_rbd_bind_expr.csv")
    df_agg = pd.read_csv(raw_dir / "aggregate_raw_data_strains.csv")
    df_fp = pd.read_csv(raw_dir / "sars2_spike_antibody_footprints.csv")
    df_aa = pd.read_csv(raw_dir / "aa_dissimilarity_metrics.csv")
    df_calc = pd.read_csv(raw_dir / "bloom_escape_calc.csv")

    # Verify reference WT residues align with Wuhan-Hu-1 Spike
    site_wt = df_eve[["i", "wt"]].drop_duplicates().sort_values("i")
    for row in site_wt.itertuples(index=False):
        if spike_prot[int(row.i) - 1] != row.wt:
            raise ValueError(f"Spike reference mismatch at {row.i}: {spike_prot[int(row.i) - 1]} != {row.wt}")

    # Copy 6M0J.pdb and 6VXX.pdb into curated/structures for 3Dmol.js
    struct_dir = curated_dir / "structures"
    struct_dir.mkdir(parents=True, exist_ok=True)
    for pdb_name in ("6M0J.pdb", "6VXX.pdb"):
        (struct_dir / pdb_name).write_bytes((raw_dir / pdb_name).read_bytes())

    ace2_dists = _compute_6m0j_ace2_distances(struct_dir / "6M0J.pdb")

    # Antibody footprints: count distinct antibody PDB complexes contacting each site
    fp_cols = [c for c in df_fp.columns if c not in ("i", "wt", "site")]
    df_fp["ab_footprint_count"] = df_fp[fp_cols].astype(bool).sum(axis=1)
    df_fp["ab_footprint_fraction"] = (df_fp["ab_footprint_count"] / float(len(fp_cols))).round(4)

    # Monthly GISAID counts: strictly separate pre-cutoff (<= cutoff_ym) vs post-cutoff (> cutoff_ym)
    ym_cols = sorted([c for c in df_month.columns if c != "mutation"])
    pre_cols = [c for c in ym_cols if c <= cutoff_ym]
    post_cols = [c for c in ym_cols if c > cutoff_ym]

    df_month["pre_cutoff_gisaid_count"] = df_month[pre_cols].sum(axis=1).astype(int)
    df_month["post_cutoff_gisaid_count"] = df_month[post_cols].sum(axis=1).astype(int)
    df_month["pre_cutoff_months_active"] = (df_month[pre_cols] > 0).sum(axis=1).astype(int)
    df_month["post_cutoff_months_active"] = (df_month[post_cols] > 0).sum(axis=1).astype(int)

    # Starr 2020 pre-cutoff RBD DMS (published Aug 2020)
    starr_mut = df_starr[["mutation", "bind_avg", "expr_avg"]].rename(
        columns={"bind_avg": "starr2020_bind_avg", "expr_avg": "starr2020_expr_avg"}
    )
    starr_site = (
        df_starr.groupby("i", as_index=False)[["bind_avg", "expr_avg"]]
        .mean()
        .rename(columns={"bind_avg": "starr2020_site_bind_mean", "expr_avg": "starr2020_site_expr_mean"})
    )

    # Bloom strain-aggregated DMS: strictly separate 'early 2020 infection' (pre-cutoff)
    # from post-2020 / Delta / Breakthrough / mRNA-vaccine / class 1-4 holdout evaluations.
    df_agg["mut_key"] = df_agg["wildtype"] + df_agg["site"].astype(str) + df_agg["mutation"]
    early_mask = df_agg["class"].str.strip() == "early 2020 infection"
    early_dms = (
        df_agg[early_mask]
        .groupby("mut_key", as_index=False)["mut_escape"]
        .agg(early2020_dms_escape_mean="mean", early2020_dms_escape_max="max")
        .rename(columns={"mut_key": "mutation"})
    )
    post_dms = (
        df_agg[~early_mask]
        .groupby("mut_key", as_index=False)["mut_escape"]
        .agg(post_cutoff_dms_escape_mean="mean", post_cutoff_dms_escape_max="max")
        .rename(columns={"mut_key": "mutation"})
    )

    # Bloom Omicron/XBB/JN.1 escape calculator site escape (strictly post-cutoff)
    calc_site = (
        df_calc.groupby("site", as_index=False)["escape"]
        .agg(calc_site_escape_mean="mean", calc_site_escape_max="max")
        .rename(columns={"site": "i"})
    )

    # Build mutation-level curated dataset
    df = df_eve.copy()
    df["mutation"] = df["wt"] + df["i"].astype(str) + df["mut"]
    df["domain"] = df["i"].apply(_spike_domain)
    df["ace2_contact_dist_angstrom"] = df["i"].map(ace2_dists)
    df["is_ace2_contact"] = df["ace2_contact_dist_angstrom"].fillna(999.0) <= 5.0

    # Merge AA dissimilarity
    df_aa_clean = df_aa[["wt", "mut", "eisenberg_weiss_diff", "charge_diff", "size_diff", "blsm62_diff"]]
    df = df.merge(df_aa_clean, on=["wt", "mut"], how="left")

    # Merge structural footprints
    df = df.merge(
        df_fp[["i", "ab_footprint_count", "ab_footprint_fraction"]],
        on="i",
        how="left",
    )

    # Merge monthly GISAID counts
    df = df.merge(
        df_month[
            [
                "mutation",
                "pre_cutoff_gisaid_count",
                "post_cutoff_gisaid_count",
                "pre_cutoff_months_active",
                "post_cutoff_months_active",
            ]
        ],
        on="mutation",
        how="left",
    )
    for col in (
        "pre_cutoff_gisaid_count",
        "post_cutoff_gisaid_count",
        "pre_cutoff_months_active",
        "post_cutoff_months_active",
    ):
        df[col] = df[col].fillna(0).astype(int)

    # Merge Starr 2020 pre-cutoff RBD DMS & Bloom pre/post DMS
    df = df.merge(starr_mut, on="mutation", how="left")
    df = df.merge(early_dms, on="mutation", how="left")
    df = df.merge(post_dms, on="mutation", how="left")
    df = df.merge(calc_site, on="i", how="left")

    # Canonical Omicron VOC mutations & Beguir et al. VOC mutations
    df_biontech = pd.read_csv(raw_dir / "biontech_voc_neutralization.csv")
    df_biontech.to_csv(curated_dir / "biontech_voc_neutralization.csv", index=False)

    omicron_mutations = set(CANONICAL_OMICRON_SPIKE_MUTATIONS)
    for row in df_biontech.itertuples(index=False):
        if "omicron" in str(row._1).lower() or str(row.Lineage).startswith(("BA.", "XBB")):
            for tok in str(row.Mutations).split():
                if not tok.endswith("-"):
                    omicron_mutations.add(tok.strip())

    df["is_omicron_voc_mutation"] = df["mutation"].isin(omicron_mutations)
    df["first_emerged_post_cutoff"] = (
        (df["pre_cutoff_gisaid_count"] <= 2) & (df["post_cutoff_gisaid_count"] >= 20)
    )
    df.to_csv(curated_dir / "spike_mutations_curated.csv", index=False)

    # Build site-level structural summary for 3Dmol.js & conserved vulnerability detection
    site_df = (
        df.groupby(["i", "wt", "domain"], as_index=False)
        .agg(
            accessibility_wcn=("accessibility_wcn", "mean"),
            fitness_eve_mean=("fitness_eve", "mean"),
            evescape_mean=("evescape", "mean"),
            evescape_max=("evescape", "max"),
            ace2_contact_dist_angstrom=("ace2_contact_dist_angstrom", "first"),
            is_ace2_contact=("is_ace2_contact", "first"),
            ab_footprint_count=("ab_footprint_count", "first"),
            ab_footprint_fraction=("ab_footprint_fraction", "first"),
            pre_cutoff_gisaid_total=("pre_cutoff_gisaid_count", "sum"),
            post_cutoff_gisaid_total=("post_cutoff_gisaid_count", "sum"),
            early2020_dms_escape_mean=("early2020_dms_escape_mean", "mean"),
            post_cutoff_dms_escape_mean=("post_cutoff_dms_escape_mean", "mean"),
            calc_site_escape_mean=("calc_site_escape_mean", "first"),
        )
        .merge(starr_site, on="i", how="left")
        .sort_values("i")
    )
    site_df.to_csv(curated_dir / "spike_structural_features.csv", index=False)

    return {
        "spike_mutations_rows": len(df),
        "spike_sites": len(site_df),
        "pre_cutoff_months": [pre_cols[0], pre_cols[-1]],
        "post_cutoff_months": [post_cols[0], post_cols[-1]],
        "omicron_voc_mutations_count": int(df["is_omicron_voc_mutation"].sum()),
        "post_cutoff_surge_mutations_count": int(df["first_emerged_post_cutoff"].sum()),
        "ace2_contact_sites_count": int(site_df["is_ace2_contact"].sum()),
    }


def _curate_organ_receptors(raw_dir: Path, curated_dir: Path) -> dict[str, Any]:
    with zipfile.ZipFile(raw_dir / "hpa_rna_consensus.tsv.zip") as z:
        df_hpa = pd.read_csv(z.open(z.namelist()[0]), sep="\t")
    with zipfile.ZipFile(raw_dir / "hpa_rna_gtex.tsv.zip") as z:
        df_gtex = pd.read_csv(z.open(z.namelist()[0]), sep="\t")
    with zipfile.ZipFile(raw_dir / "hpa_normal_ihc.tsv.zip") as z:
        df_ihc = pd.read_csv(z.open(z.namelist()[0]), sep="\t")

    df_hpa = df_hpa[df_hpa["Gene name"].isin(TARGET_RECEPTORS)].copy()
    df_gtex = df_gtex[df_gtex["Gene name"].isin(TARGET_RECEPTORS)].copy()
    df_ihc = df_ihc[df_ihc["Gene name"].isin(TARGET_RECEPTORS)].copy()
    df_ihc["ihc_score"] = df_ihc["Level"].map(IHC_LEVEL_TO_SCORE)

    rows: list[dict[str, Any]] = []
    for gene in TARGET_RECEPTORS:
        gene_hpa = df_hpa[df_hpa["Gene name"] == gene]
        gene_gtex = df_gtex[df_gtex["Gene name"] == gene]
        gene_ihc = df_ihc[df_ihc["Gene name"] == gene]
        ensembl_id = (
            str(gene_hpa["Gene"].iloc[0])
            if not gene_hpa.empty
            else (str(gene_gtex["Gene"].iloc[0]) if not gene_gtex.empty else "")
        )

        for organ, mapping in ORGAN_TISSUE_MAP.items():
            sub_hpa = gene_hpa[gene_hpa["Tissue"].isin(mapping["hpa_rna"])]
            sub_gtex = gene_gtex[gene_gtex["Tissue"].isin(mapping["gtex_rna"])]
            sub_ihc = gene_ihc[gene_ihc["Tissue"].isin(mapping["hpa_ihc"])]

            hpa_ntpm = float(sub_hpa["nTPM"].mean()) if not sub_hpa.empty else 0.0
            hpa_max_ntpm = float(sub_hpa["nTPM"].max()) if not sub_hpa.empty else 0.0
            gtex_ntpm = float(sub_gtex["nTPM"].mean()) if not sub_gtex.empty else 0.0

            valid_ihc = sub_ihc["ihc_score"].dropna()
            ihc_score = float(valid_ihc.mean()) if not valid_ihc.empty else None
            ihc_max_score = float(valid_ihc.max()) if not valid_ihc.empty else None
            ihc_levels = sorted(sub_ihc["Level"].dropna().unique().tolist())

            # Normalized receptor availability index in [0, 1] combining log-scaled mean/GTEx nTPM
            # with cell-type-peak protein IHC evidence (entry depends on permissive cell subpopulations)
            ntpm_ref = (0.5 * hpa_ntpm + 0.5 * gtex_ntpm) if gtex_ntpm > 0 else hpa_ntpm
            rna_norm = float(np.clip(np.log1p(ntpm_ref) / np.log1p(120.0), 0.0, 1.0))
            if ihc_max_score is not None:
                protein_norm = float(np.clip((0.7 * ihc_max_score + 0.3 * ihc_score) / 3.0, 0.0, 1.0))
                combined = round(0.55 * rna_norm + 0.45 * protein_norm, 4)
                quality = "High (RNA Consensus + GTEx + HPA Protein IHC)"
            else:
                combined = round(rna_norm, 4)
                quality = "Moderate (RNA Consensus + GTEx)"

            rows.append(
                {
                    "organ": organ,
                    "gene_symbol": gene,
                    "ensembl_id": ensembl_id,
                    "hpa_consensus_mean_ntpm": round(hpa_ntpm, 3),
                    "hpa_consensus_max_ntpm": round(hpa_max_ntpm, 3),
                    "gtex_mean_ntpm": round(gtex_ntpm, 3),
                    "hpa_ihc_mean_score": round(ihc_score, 3) if ihc_score is not None else None,
                    "hpa_ihc_max_score": round(ihc_max_score, 3) if ihc_max_score is not None else None,
                    "hpa_ihc_levels": ";".join(ihc_levels) if ihc_levels else "N/A",
                    "normalized_expression_index": combined,
                    "source_tissues_rna": ";".join(sorted(sub_hpa["Tissue"].unique().tolist())),
                    "source_tissues_gtex": ";".join(sorted(sub_gtex["Tissue"].unique().tolist())),
                    "source_tissues_ihc": ";".join(sorted(sub_ihc["Tissue"].unique().tolist())),
                    "data_quality": quality,
                    "provenance": "Human Protein Atlas v24 (Consensus/GTEx/Normal IHC)",
                }
            )

    out_df = pd.DataFrame(rows)
    out_df.to_csv(curated_dir / "organ_receptor_expression.csv", index=False)
    out_df.to_json(curated_dir / "organ_receptor_expression.json", orient="records", indent=2)
    return {
        "organ_receptor_rows": len(out_df),
        "organs": sorted(ORGAN_TISSUE_MAP.keys()),
        "receptors": TARGET_RECEPTORS,
    }


def _curate_ndaro_amr(raw_dir: Path, curated_dir: Path) -> dict[str, Any]:
    df_cat = pd.read_csv(raw_dir / "ReferenceGeneCatalog.txt", sep="\t", low_memory=False)
    df_mut = pd.read_csv(raw_dir / "AMRProt-mutation.tsv", sep="\t")
    df_sus = pd.read_csv(raw_dir / "AMRProt-susceptible.tsv", sep="\t")

    # Normalize column headers (strip leading #)
    df_cat.columns = [c.lstrip("#") for c in df_cat.columns]
    df_mut.columns = [c.lstrip("#") for c in df_mut.columns]
    df_sus.columns = [c.lstrip("#") for c in df_sus.columns]

    # Parse susceptible protein sequences (wild-type bacterial reference genes before AMR point mutations)
    sus_records = list(SeqIO.parse(str(raw_dir / "AMRProt-susceptible.fa"), "fasta"))
    SeqIO.write(sus_records, str(curated_dir / "ndaro_susceptible_proteins.fasta"), "fasta")

    sus_seq_map: dict[str, str] = {}
    for rec in sus_records:
        acc = rec.id.split("|")[0]
        sus_seq_map[acc] = str(rec.seq).rstrip("*")

    # Extract temporal allele counts by year across bla, mcr, qnr
    yearly_frames = []
    for gene_fam, fname in [("bla", "ndaro_counts_bla.tsv"), ("mcr", "ndaro_counts_mcr.tsv"), ("qnr", "ndaro_counts_qnr.tsv")]:
        df_y = pd.read_csv(raw_dir / fname, sep="\t")
        df_y["family"] = gene_fam
        yearly_frames.append(df_y)
    df_yearly = pd.concat(yearly_frames, ignore_index=True)
    df_yearly.to_csv(curated_dir / "ndaro_allele_counts_by_year.csv", index=False)

    # Curate point-mutation AMR table enriched with whether wild-type sequence is present
    df_mut["has_susceptible_ref"] = df_mut["accession_version"].isin(sus_seq_map)
    df_mut.to_csv(curated_dir / "ndaro_amr_mutations.csv", index=False)

    # Curate compact NDARO gene catalog summary
    keep_cols = [
        c
        for c in (
            "allele",
            "gene_family",
            "product_name",
            "scope",
            "type",
            "subtype",
            "class",
            "subclass",
            "refseq_protein_accession",
            "refseq_nucleotide_accession",
            "db_version",
        )
        if c in df_cat.columns
    ]
    df_cat_compact = df_cat[df_cat["type"] == "AMR"][keep_cols].copy()
    df_cat_compact.to_csv(curated_dir / "ndaro_amr_catalog.csv", index=False)
    df_sus.to_csv(curated_dir / "ndaro_susceptible_metadata.csv", index=False)

    return {
        "ndaro_catalog_rows": len(df_cat_compact),
        "ndaro_point_mutations": len(df_mut),
        "ndaro_susceptible_proteins": len(sus_records),
        "ndaro_yearly_rows": len(df_yearly),
    }


def run_ingestion(force: bool = False) -> dict[str, Any]:
    settings = get_settings()
    settings.ensure_directories()
    raw_dir = settings.DATA_RAW_DIR
    curated_dir = settings.DATA_CURATED_DIR

    downloads: dict[str, Path] = {
        "ncbi_wuhan_hu1_fasta": _download_file(DATASET_URLS["ncbi_wuhan_hu1_fasta"], raw_dir / "NC_045512.2.fasta", force),
        "pdb_6M0J": _download_file(DATASET_URLS["pdb_6M0J"], raw_dir / "6M0J.pdb", force),
        "pdb_6VXX": _download_file(DATASET_URLS["pdb_6VXX"], raw_dir / "6VXX.pdb", force),
        "evescape_full_spike": _download_file(DATASET_URLS["evescape_full_spike"], raw_dir / "full_spike_evescape.csv", force),
        "evescape_gisaid_monthly": _download_file(DATASET_URLS["evescape_gisaid_monthly"], raw_dir / "single_mutant_count_by_month.csv", force),
        "starr2020_rbd_dms": _download_file(DATASET_URLS["starr2020_rbd_dms"], raw_dir / "Starr2020_rbd_bind_expr.csv", force),
        "bloom_rbd_escape_strains": _download_file(DATASET_URLS["bloom_rbd_escape_strains"], raw_dir / "aggregate_raw_data_strains.csv", force),
        "sars2_antibody_footprints": _download_file(DATASET_URLS["sars2_antibody_footprints"], raw_dir / "sars2_spike_antibody_footprints.csv", force),
        "aa_dissimilarity_metrics": _download_file(DATASET_URLS["aa_dissimilarity_metrics"], raw_dir / "aa_dissimilarity_metrics.csv", force),
        "biontech_voc_neutralization": _download_file(DATASET_URLS["biontech_voc_neutralization"], raw_dir / "biontech_voc_neutralization.csv", force),
        "bloom_escape_calc": _download_file(DATASET_URLS["bloom_escape_calc"], raw_dir / "bloom_escape_calc.csv", force),
        "hpa_rna_consensus_zip": _download_file(DATASET_URLS["hpa_rna_consensus_zip"], raw_dir / "hpa_rna_consensus.tsv.zip", force),
        "hpa_rna_gtex_zip": _download_file(DATASET_URLS["hpa_rna_gtex_zip"], raw_dir / "hpa_rna_gtex.tsv.zip", force),
        "hpa_normal_ihc_zip": _download_file(DATASET_URLS["hpa_normal_ihc_zip"], raw_dir / "hpa_normal_ihc.tsv.zip", force),
        "ndaro_gene_catalog": _download_file(DATASET_URLS["ndaro_gene_catalog"], raw_dir / "ReferenceGeneCatalog.txt", force),
        "ndaro_amr_mutations": _download_file(DATASET_URLS["ndaro_amr_mutations"], raw_dir / "AMRProt-mutation.tsv", force),
        "ndaro_susceptible_tsv": _download_file(DATASET_URLS["ndaro_susceptible_tsv"], raw_dir / "AMRProt-susceptible.tsv", force),
        "ndaro_susceptible_fa": _download_file(DATASET_URLS["ndaro_susceptible_fa"], raw_dir / "AMRProt-susceptible.fa", force),
        "ndaro_counts_bla": _download_file(DATASET_URLS["ndaro_counts_bla"], raw_dir / "ndaro_counts_bla.tsv", force),
        "ndaro_counts_mcr": _download_file(DATASET_URLS["ndaro_counts_mcr"], raw_dir / "ndaro_counts_mcr.tsv", force),
        "ndaro_counts_qnr": _download_file(DATASET_URLS["ndaro_counts_qnr"], raw_dir / "ndaro_counts_qnr.tsv", force),
        "influenza_ha_prot": _download_file(DATASET_URLS["influenza_ha_prot"], raw_dir / "influenza_ha_prot.fasta", force),
        "influenza_ha_cds": _download_file(DATASET_URLS["influenza_ha_cds"], raw_dir / "influenza_ha_cds.fasta", force),
        "nipah_g_prot": _download_file(DATASET_URLS["nipah_g_prot"], raw_dir / "nipah_g_prot.fasta", force),
        "nipah_g_cds": _download_file(DATASET_URLS["nipah_g_cds"], raw_dir / "nipah_g_cds.fasta", force),
        "lassa_gpc_prot": _download_file(DATASET_URLS["lassa_gpc_prot"], raw_dir / "lassa_gpc_prot.fasta", force),
        "lassa_gpc_cds": _download_file(DATASET_URLS["lassa_gpc_cds"], raw_dir / "lassa_gpc_cds.fasta", force),
    }

    _, spike_prot = _curate_wuhan_reference(raw_dir, curated_dir)
    viral_panel_summary = _curate_viral_panel_references(raw_dir, curated_dir)
    cutoff_ym = settings.TEMPORAL_CUTOFF_DATE[:7]
    spike_summary = _curate_spike_and_temporal_data(raw_dir, curated_dir, spike_prot, cutoff_ym=cutoff_ym)
    organ_summary = _curate_organ_receptors(raw_dir, curated_dir)
    ndaro_summary = _curate_ndaro_amr(raw_dir, curated_dir)

    curated_checksums = {
        str(p.relative_to(curated_dir)).replace("\\", "/"): _sha256(p)
        for p in sorted(curated_dir.rglob("*"))
        if p.is_file() and p.name != "dataset_manifest.json"
    }

    manifest = {
        "generated_at_utc": datetime.now(UTC).isoformat(),
        "temporal_cutoff_date": settings.TEMPORAL_CUTOFF_DATE,
        "sources": DATASET_URLS,
        "raw_files": {k: v.name for k, v in downloads.items()},
        "summaries": {
            "spike_and_temporal": spike_summary,
            "viral_panel_references": viral_panel_summary,
            "organ_receptors": organ_summary,
            "ndaro_amr": ndaro_summary,
        },
        "curated_checksums_sha256": curated_checksums,
    }
    manifest_path = curated_dir / "dataset_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    logger.info("Dataset ingestion complete. Manifest written to %s", manifest_path)
    try:
        from app.db.repository import get_repository

        get_repository().sync_all_reference_tables()
    except Exception as exc:  # noqa: BLE001
        logger.warning("Reference DB sync after ingestion skipped: %s", exc)
    return manifest


if __name__ == "__main__":
    configure_logging()
    parser = argparse.ArgumentParser(description="Ingest and curate MED-02 public datasets.")
    parser.add_argument("--force", action="store_true", help="Re-download cached raw files.")
    args = parser.parse_args()
    summary = run_ingestion(force=args.force)
    print(json.dumps(summary["summaries"], indent=2))
