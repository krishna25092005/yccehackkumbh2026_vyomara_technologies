"""Tests for temporal-holdout metrics, zero leakage, and blind FASTA decoy gate."""

from __future__ import annotations

import json
from pathlib import Path

from app.core.config import get_settings
from app.ml.inference import analyze_fasta_sequences


def test_temporal_holdout_beats_random_baseline() -> None:
    settings = get_settings()
    metrics = json.loads((settings.ARTIFACTS_DIR / "evaluation_metrics.json").read_text(encoding="utf-8"))
    voc = metrics["benchmarks"]["temporal_future_voc_holdout"]
    dms = metrics["benchmarks"]["post_cutoff_dms_escape_holdout"]
    audit = metrics["leakage_audits"]["voc_temporal_holdout"]

    assert audit["passed"] is True
    assert audit["overlap_count"] == 0
    assert audit["forbidden_features_found"] == []

    assert voc["auroc"] >= 0.78
    assert voc["auroc"] > voc["random_baseline"]["auroc_mean"] + 0.25
    assert voc["recall_at_top_15pct"] > voc["random_baseline"]["recall_at_top_k_mean"] + 0.30

    assert dms["auroc"] >= 0.75
    assert dms["recall_at_0_5"] >= 0.65


def test_blind_fasta_separates_threats_from_neutral_decoys() -> None:
    settings = get_settings()
    sample_fasta = (settings.DATA_CURATED_DIR / "sample_blind_test.fasta").read_text(encoding="utf-8")
    truth = json.loads((Path(__file__).resolve().parent / "fixtures" / "blind_test_truth.json").read_text(encoding="utf-8"))

    results = analyze_fasta_sequences(sample_fasta)
    assert len(results) == len(truth)
    for res in results:
        expected = truth[res.record_id]
        assert res.pathogen_match == expected["expected_pathogen"], res.record_id
        assert res.classification == expected["expected_role"], (
            f"{res.record_id} classified as {res.classification}, expected {expected['expected_role']}"
        )
