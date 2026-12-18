"""Tests for FASTA parsing, Spike/NDARO alignment, synonymous decoys, and zero-leakage guard."""

from __future__ import annotations

from pathlib import Path

import pytest
from Bio import SeqIO

from app.bio.alignment import (
    align_spike_record,
    align_viral_panel_record,
    load_wuhan_spike_references,
)
from app.bio.bacterial_amr import screen_bacterial_amr
from app.bio.fasta_parser import parse_fasta_content
from app.bio.leakage_guard import verify_temporal_split
from app.core.config import get_settings


def test_parse_valid_and_invalid_fasta() -> None:
    sample = Path(get_settings().DATA_CURATED_DIR / "sample_blind_test.fasta").read_text(encoding="utf-8")
    records = parse_fasta_content(sample)
    assert len(records) == 7
    assert any(r.seq_type == "nucleotide" for r in records)
    assert any(r.seq_type == "protein" for r in records)

    with pytest.raises(ValueError):
        parse_fasta_content("NOT_A_FASTA")


def test_synonymous_nucleotide_decoy_yields_zero_aa_mutations() -> None:
    sample = Path(get_settings().DATA_CURATED_DIR / "sample_blind_test.fasta").read_text(encoding="utf-8")
    records = {r.record_id: r for r in parse_fasta_content(sample)}
    aln = align_spike_record(records["SAMPLE_BETA_03"])
    assert aln.pathogen_match == "sars_cov_2_spike"
    assert aln.identity_fraction == 1.0
    assert aln.synonymous_nt_changes > 0
    assert len(aln.mutations) == 0


def test_premature_stop_codon_flagged_non_viable() -> None:
    sample = Path(get_settings().DATA_CURATED_DIR / "sample_blind_test.fasta").read_text(encoding="utf-8")
    records = {r.record_id: r for r in parse_fasta_content(sample)}
    aln = align_spike_record(records["SAMPLE_GAMMA_05"])
    assert aln.has_premature_stop is True
    assert any(m.mut_type == "stop_gain" for m in aln.mutations)


def test_rbd_fragment_alignment_maps_global_spike_coordinates() -> None:
    _, ref_prot = load_wuhan_spike_references()
    rbd = list(ref_prot[330:531])  # 1-based 331..531
    # Introduce N501Y at global 501 (local index 501 - 331 = 170)
    rbd[170] = "Y"
    rec = parse_fasta_content(f">RBD_FRAG\n{''.join(rbd)}\n")[0]
    aln = align_spike_record(rec)
    assert aln.pathogen_match == "sars_cov_2_spike"
    assert any(m.mutation == "N501Y" for m in aln.mutations)


def test_bacterial_ndaro_amr_detection() -> None:
    sample = Path(get_settings().DATA_CURATED_DIR / "sample_blind_test.fasta").read_text(encoding="utf-8")
    records = {r.record_id: r for r in parse_fasta_content(sample)}
    hit = screen_bacterial_amr(records["SAMPLE_BAC_06"])
    ctrl = screen_bacterial_amr(records["SAMPLE_BAC_07"])
    assert hit is not None and hit.is_amr_threat is True
    assert hit.gene_symbol == "acrR"
    assert ctrl is not None and ctrl.classification == "susceptible_wildtype"


def test_leakage_guard_catches_overlap_and_forbidden_features() -> None:
    ok = verify_temporal_split(
        cutoff_date="2021-10-31",
        train_keys=["N501A", "K417A"],
        holdout_keys=["N501Y", "E484A"],
        feature_columns=["esm2_llr", "accessibility_wcn"],
        max_train_ym="2021-10",
        min_holdout_ym="2021-11",
    )
    assert ok.passed is True

    with pytest.raises(AssertionError):
        verify_temporal_split(
            cutoff_date="2021-10-31",
            train_keys=["N501Y"],
            holdout_keys=["N501Y"],
            feature_columns=["esm2_llr"],
        )

    with pytest.raises(AssertionError):
        verify_temporal_split(
            cutoff_date="2021-10-31",
            train_keys=["N501A"],
            holdout_keys=["N501Y"],
            feature_columns=["esm2_llr", "post_cutoff_gisaid_count"],
        )


def test_viral_panel_alignment_influenza_nipah_lassa() -> None:
    ref_dir = get_settings().DATA_CURATED_DIR / "viral_references"
    for pathogen in ("influenza", "nipah", "lassa"):
        prot = list(str(next(SeqIO.parse(str(ref_dir / f"{pathogen}_protein.fasta"), "fasta")).seq))
        prot[149] = "W" if prot[149] != "W" else "D"
        rec = parse_fasta_content(f">{pathogen.upper()}_VAR\n{''.join(prot)}\n")[0]
        aln = align_viral_panel_record(rec)
        assert aln is not None
        assert aln.pathogen_match == pathogen
        assert len(aln.mutations) == 1
        assert aln.mutations[0].site == 150

        # Premature stop codon check
        stop_prot = list(prot)
        stop_prot[120] = "*"
        rec_stop = parse_fasta_content(f">{pathogen.upper()}_STOP\n{''.join(stop_prot)}\n")[0]
        aln_stop = align_viral_panel_record(rec_stop)
        assert aln_stop is not None and aln_stop.has_premature_stop is True
