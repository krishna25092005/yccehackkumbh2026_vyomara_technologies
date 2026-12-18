"""Provenance for every external dataset and service the platform draws on.

Surfaced by ``GET /api/v1/evaluation/data-sources`` and rendered in the
evaluation page's data-provenance panel. Keeping it in one place means a
reviewer can see exactly what the predictions rest on.
"""

from __future__ import annotations

from typing import Any, Final

DATA_SOURCES: Final[list[dict[str, Any]]] = [
    {
        "category": "Reference genomes & structures",
        "name": "NCBI Nucleotide",
        "detail": "Wuhan-Hu-1 reference genome and spike CDS (NC_045512.2); "
        "influenza HA, Nipah G and Lassa GPC reference panels.",
        "url": "https://www.ncbi.nlm.nih.gov/nuccore/",
        "licence": "Public domain (US Government work)",
    },
    {
        "category": "Reference genomes & structures",
        "name": "RCSB Protein Data Bank",
        "detail": "Experimental spike structures 6M0J (RBD–ACE2) and 6VXX "
        "(closed trimer) used for residue mapping and 3D heatmaps.",
        "url": "https://www.rcsb.org/",
        "licence": "CC0 1.0",
    },
    {
        "category": "Small-molecule reference data",
        "name": "NCBI PubChem",
        "detail": "Compound identity, computed physicochemical properties, and "
        "precomputed 3D conformers used as docking ligands.",
        "url": "https://pubchem.ncbi.nlm.nih.gov/",
        "licence": "Public domain (US Government work)",
    },
    {
        "category": "Escape & fitness measurements",
        "name": "EVEscape (OATML-Markslab)",
        "detail": "Curated spike mutation summaries, GISAID monthly single-mutant "
        "counts, antibody footprints, and amino-acid dissimilarity metrics.",
        "url": "https://github.com/OATML-Markslab/EVEscape",
        "licence": "See upstream repository",
    },
    {
        "category": "Escape & fitness measurements",
        "name": "Bloom Lab deep mutational scanning",
        "detail": "RBD antibody-escape measurements and the Starr 2020 RBD "
        "binding/expression DMS used for the unseen-site holdout.",
        "url": "https://github.com/jbloomlab/",
        "licence": "See upstream repository",
    },
    {
        "category": "Host expression",
        "name": "Human Protein Atlas",
        "detail": "Consensus RNA and normal-tissue IHC receptor expression "
        "across the five modelled organ compartments.",
        "url": "https://www.proteinatlas.org/",
        "licence": "CC BY-SA 3.0",
    },
    {
        "category": "Host expression",
        "name": "GTEx",
        "detail": "Bulk tissue RNA expression, consumed via the Human Protein "
        "Atlas GTEx distribution.",
        "url": "https://gtexportal.org/",
        "licence": "See GTEx portal terms",
    },
    {
        "category": "Antimicrobial resistance",
        "name": "NCBI NDARO",
        "detail": "Reference gene catalogue, resistance-conferring point "
        "mutations, and susceptible reference alleles for the bacterial panel.",
        "url": "https://www.ncbi.nlm.nih.gov/pathogens/antimicrobial-resistance/",
        "licence": "Public domain (US Government work)",
    },
    {
        "category": "Optional compute services",
        "name": "NVIDIA BioNeMo NIM",
        "detail": "DiffDock pose generation and GenMol molecule generation. "
        "Optional: the scored pipeline and temporal holdout never call it.",
        "url": "https://build.nvidia.com/",
        "licence": "NVIDIA API terms",
    },
    {
        "category": "Models",
        "name": "ESM2 (facebook/esm2_t6_8M_UR50D)",
        "detail": "Protein language model run locally for masked-marginal "
        "log-likelihood ratios and contextual embeddings.",
        "url": "https://huggingface.co/facebook/esm2_t6_8M_UR50D",
        "licence": "MIT",
    },
]
