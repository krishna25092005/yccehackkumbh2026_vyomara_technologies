"""Recall@Top-K fractions and the measured stage timings (MED-02 HC-2 / HC-3)."""

from __future__ import annotations

import numpy as np
from fastapi.testclient import TestClient

from app.main import app
from app.ml.trainer import RECALL_FRACTIONS, _evaluate_binary, _recalls_at_fractions


def test_recall_fractions_cover_the_med02_named_budgets() -> None:
    assert 0.10 in RECALL_FRACTIONS and 0.20 in RECALL_FRACTIONS


def test_recall_at_fractions_counts_positives_inside_each_budget() -> None:
    y = np.array([1, 0, 0, 1, 0, 0, 0, 0, 1, 0])
    scores = np.array([0.9, 0.1, 0.2, 0.8, 0.3, 0.05, 0.02, 0.01, 0.7, 0.4])
    got = _recalls_at_fractions(y, scores)
    # Top 10% of 10 rows is one row: only the 0.9 positive, so 1 of 3 positives.
    assert got["recall_at_top_10pct"] == round(1 / 3, 4)
    # Top 20% is two rows: both are positives (0.9 and 0.8).
    assert got["recall_at_top_20pct"] == round(2 / 3, 4)


def test_recall_never_decreases_as_the_budget_grows() -> None:
    rng = np.random.default_rng(0)
    y = (rng.random(400) < 0.1).astype(int)
    scores = rng.random(400)
    got = _recalls_at_fractions(y, scores)
    ordered = [got[f"recall_at_top_{round(f * 100)}pct"] for f in RECALL_FRACTIONS]
    assert ordered == sorted(ordered)


def test_each_benchmark_reports_its_own_fraction_under_an_honest_key() -> None:
    y = np.array([1, 0, 0, 1, 0, 0, 0, 0, 1, 0])
    scores = np.array([0.9, 0.1, 0.2, 0.8, 0.3, 0.05, 0.02, 0.01, 0.7, 0.4])
    out = _evaluate_binary(y, scores, top_k_frac=0.20)
    assert out["primary_top_k_frac"] == 0.20
    assert out["recall_at_primary_top_k"] == out["recall_at_top_20pct"]
    for key in ("recall_at_top_10pct", "recall_at_top_20pct"):
        assert key in out and key in out["random_baseline"]


def test_ode_run_reports_its_own_solve_time_against_the_budget() -> None:
    body = {
        "pathogen_profile": "sars_cov_2_spike",
        "receptor_affinity": 1.0,
        "neutralization_rate": 0.35,
        "antibody_escape": 0.2,
        "viability_factor": 0.9,
        "systemic_transfer_scale": 1.0,
        "horizon_hours": 240,
    }
    with TestClient(app) as client:
        res = client.post("/api/v1/simulation/run", json=body)
    assert res.status_code == 200
    data = res.json()
    assert data["solver_budget_ms"] == 200.0
    assert 0 < data["solver_ms"] < 5000


def test_blind_fasta_run_reports_stage_timing() -> None:
    with TestClient(app) as client:
        res = client.post("/api/v1/sequences/analyze-sample")
    assert res.status_code == 200
    summary = res.json()["summary"]
    assert summary["stage_gate_seconds"] == 10.0
    assert summary["processing_ms"] > 0
    assert summary["within_stage_gate"] is (summary["processing_ms"] <= 10_000.0)


def test_time_machine_replay_is_internally_consistent() -> None:
    with TestClient(app) as client:
        res = client.get("/api/v1/evaluation/time-machine")
    assert res.status_code == 200
    d = res.json()

    # The frozen model saw nothing from the unseen set.
    assert d["leakage"]["passed"] is True
    assert d["leakage"]["overlap_count"] == 0
    assert d["frozen"]["declared_boundary_month"] < d["unseen"]["declared_boundary_month"]
    assert d["unseen"]["positives"] + d["unseen"]["negatives"] == d["unseen"]["holdout_count"]

    muts = d["omicron_mutations"]
    n = d["unseen"]["holdout_count"]
    assert len(muts) == d["summary"]["omicron_count"] > 0
    assert d["summary"]["seen_before_cutoff"] == sum(1 for m in muts if m["pre_cutoff_count"] > 0)
    assert [m["rank"] for m in muts] == sorted(m["rank"] for m in muts)
    assert all(1 <= m["rank"] <= n for m in muts)

    # The headline counts must be recomputable from the listed mutations.
    for pct in (10, 15, 20):
        counted = sum(1 for m in muts if m["top_fraction"] <= pct / 100)
        assert counted == d["summary"][f"within_top_{pct}pct"]
