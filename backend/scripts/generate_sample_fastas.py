"""Generate realistic blind multi-FASTA test inputs (real threats vs neutral decoys)."""

from __future__ import annotations

import json
from pathlib import Path

from Bio import SeqIO
from Bio.Seq import Seq
from Bio.SeqRecord import SeqRecord

from app.core.config import get_settings


def _mutate_protein(seq: str, edits: dict[int, str]) -> str:
    chars = list(seq)
    for pos1, new_aa in edits.items():
        chars[pos1 - 1] = new_aa
    return "".join(chars)


def _synonymous_mutate_cds(cds: str, codon_positions_1based: list[int]) -> str:
    """Create purely synonymous (silent) nucleotide mutations in Spike CDS."""
    syn_map = {
        "TTT": "TTC", "TTC": "TTT",
        "TTA": "TTG", "TTG": "TTA",
        "TCT": "TCC", "TCC": "TCT",
        "TAT": "TAC", "TAC": "TAT",
        "TGT": "TGC", "TGC": "TGT",
        "GCT": "GCC", "GCC": "GCT",
        "GGT": "GGC", "GGC": "GGT",
        "GAA": "GAG", "GAG": "GAA",
        "GAT": "GAC", "GAC": "GAT",
        "AAA": "AAG", "AAG": "AAA",
    }
    codons = [cds[i : i + 3] for i in range(0, len(cds), 3)]
    changed = 0
    for idx in codon_positions_1based:
        c = codons[idx - 1]
        if c in syn_map:
            codons[idx - 1] = syn_map[c]
            changed += 1
    if changed == 0:
        raise RuntimeError("No synonymous codons replaced.")
    return "".join(codons)


def generate_blind_samples() -> None:
    settings = get_settings()
    curated = settings.DATA_CURATED_DIR
    cds_rec = next(SeqIO.parse(str(curated / "wuhan_hu1_spike_cds.fasta"), "fasta"))
    prot_rec = next(SeqIO.parse(str(curated / "wuhan_hu1_spike_protein.fasta"), "fasta"))
    ref_cds = str(cds_rec.seq).upper()
    ref_prot = str(prot_rec.seq).upper()

    # Load real Escherichia acrR (WP_000101737.1) bacterial reference
    sus_recs = {r.id.split("|")[0]: r for r in SeqIO.parse(str(curated / "ndaro_susceptible_proteins.fasta"), "fasta")}
    acrr_rec = sus_recs["WP_000101737.1"]
    acrr_seq = str(acrr_rec.seq).rstrip("*")

    # Blind records with opaque IDs (model receives zero hint from headers)
    records = [
        # 1. Real post-cutoff Omicron-like RBD escape + Furin tropism cluster
        SeqRecord(
            Seq(_mutate_protein(ref_prot, {
                339: "D", 417: "N", 440: "K", 477: "N", 478: "K",
                484: "A", 498: "R", 501: "Y", 614: "G", 681: "H",
            })),
            id="SAMPLE_ALPHA_01",
            description="Blind clinical isolate spike sequence 01",
        ),
        # 2. Real escape + ACE2 affinity enhancer (Beta/Gamma-like RBD threat)
        SeqRecord(
            Seq(_mutate_protein(ref_prot, {417: "N", 452: "R", 484: "K", 501: "Y", 614: "G"})),
            id="SAMPLE_ALPHA_02",
            description="Blind clinical isolate spike sequence 02",
        ),
        # 3. Harmless synonymous nucleotide decoy (10 silent codon changes -> 0 AA mutations)
        SeqRecord(
            Seq(_synonymous_mutate_cds(ref_cds, [12, 45, 110, 204, 340, 455, 512, 620, 810, 990])),
            id="SAMPLE_BETA_03",
            description="Blind nucleotide surveillance sequence 03",
        ),
        # 4. Harmless conservative non-escape missense decoy (far from RBD/epitopes, conservative AA swaps)
        SeqRecord(
            Seq(_mutate_protein(ref_prot, {11: "I", 1229: "I"})),
            id="SAMPLE_BETA_04",
            description="Blind clinical isolate spike sequence 04",
        ),
        # 5. Non-viable premature stop-codon truncation decoy
        SeqRecord(
            Seq(_mutate_protein(ref_prot, {410: "*"})),
            id="SAMPLE_GAMMA_05",
            description="Blind clinical isolate spike sequence 05",
        ),
        # 6. Bacterial AMR threat (curated NCBI NDARO acrR T5N + R45C multidrug resistance mutations)
        SeqRecord(
            Seq(_mutate_protein(acrr_seq, {5: "N", 45: "C"})),
            id="SAMPLE_BAC_06",
            description="Blind bacterial isolate sequence 06",
        ),
        # 7. Bacterial susceptible wildtype control (0 mutations)
        SeqRecord(
            Seq(acrr_seq),
            id="SAMPLE_BAC_07",
            description="Blind bacterial isolate sequence 07",
        ),
    ]

    out_fasta = curated / "sample_blind_test.fasta"
    SeqIO.write(records, str(out_fasta), "fasta")

    truth = {
        "SAMPLE_ALPHA_01": {"expected_role": "threat", "expected_pathogen": "sars_cov_2_spike"},
        "SAMPLE_ALPHA_02": {"expected_role": "threat", "expected_pathogen": "sars_cov_2_spike"},
        "SAMPLE_BETA_03": {"expected_role": "neutral_decoy", "expected_pathogen": "sars_cov_2_spike"},
        "SAMPLE_BETA_04": {"expected_role": "neutral_decoy", "expected_pathogen": "sars_cov_2_spike"},
        "SAMPLE_GAMMA_05": {"expected_role": "non_viable", "expected_pathogen": "sars_cov_2_spike"},
        "SAMPLE_BAC_06": {"expected_role": "threat", "expected_pathogen": "bacterial_amr"},
        "SAMPLE_BAC_07": {"expected_role": "neutral_decoy", "expected_pathogen": "bacterial_amr"},
    }
    truth_dir = Path(__file__).resolve().parents[1] / "tests" / "fixtures"
    truth_dir.mkdir(parents=True, exist_ok=True)
    (truth_dir / "blind_test_truth.json").write_text(json.dumps(truth, indent=2), encoding="utf-8")
    print(f"Wrote {out_fasta} ({len(records)} records) and blind_test_truth.json")


if __name__ == "__main__":
    generate_blind_samples()
