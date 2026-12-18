"""End-to-end FastAPI integration tests."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_and_root() -> None:
    r_root = client.get("/")
    assert r_root.status_code == 200
    r_health = client.get("/api/v1/health")
    assert r_health.status_code == 200
    body = r_health.json()
    assert body["status"] == "ok"
    assert body["artifacts_ready"] is True
    assert body["temporal_cutoff_date"] == "2021-10-31"


def test_sample_blind_fasta_and_multipart_upload() -> None:
    r = client.post("/api/v1/sequences/analyze-sample")
    assert r.status_code == 200
    data = r.json()
    assert data["summary"]["total_records"] == 7
    assert data["summary"]["threats"] == 3
    assert data["summary"]["neutral_decoys"] == 3
    assert data["summary"]["non_viable"] == 1
    job_id = data["job_id"]

    r_job = client.get(f"/api/v1/sequences/jobs/{job_id}")
    assert r_job.status_code == 200
    assert r_job.json()["job_id"] == job_id

    r_jobs = client.get("/api/v1/sequences/jobs")
    assert r_jobs.status_code == 200
    assert len(r_jobs.json()["jobs"]) >= 1


def test_invalid_fasta_returns_400() -> None:
    r = client.post(
        "/api/v1/sequences/analyze-text",
        json={"filename": "bad.fasta", "fasta_content": "invalid content without header"},
    )
    assert r.status_code == 400


def test_simulation_what_if_and_tropism_endpoints() -> None:
    r_t = client.get("/api/v1/tropism/organs?receptor_affinity=1.6&furin_cleavage_factor=1.3")
    assert r_t.status_code == 200
    assert len(r_t.json()["organs"]) == 5

    r_rec = client.get("/api/v1/tropism/receptors?gene_symbol=ACE2")
    assert r_rec.status_code == 200
    assert r_rec.json()["count"] == 5

    r_wi = client.post(
        "/api/v1/simulation/what-if",
        json={
            "scenarios": [
                {"name": "WT", "params": {"receptor_affinity": 1.0, "neutralization_rate": 0.35}},
                {"name": "Esc", "params": {"receptor_affinity": 2.0, "neutralization_rate": 0.35, "antibody_escape": 0.7}},
            ]
        },
    )
    assert r_wi.status_code == 200
    sc = r_wi.json()["scenarios"]
    assert sc[1]["simulation"]["total_systemic_auc"] > sc[0]["simulation"]["total_systemic_auc"]


def test_visualization_evaluation_and_report_endpoints() -> None:
    r_3d = client.get("/api/v1/visualization/3dmol?pdb_id=6M0J")
    assert r_3d.status_code == 200
    assert r_3d.json()["residue_count"] == 194

    r_pdb = client.get("/api/v1/visualization/pdb/6M0J")
    assert r_pdb.status_code == 200
    assert b"ATOM" in r_pdb.content

    r_m = client.get("/api/v1/evaluation/metrics")
    assert r_m.status_code == 200
    assert r_m.json()["benchmarks"]["temporal_future_voc_holdout"]["auroc"] >= 0.78

    r_la = client.get("/api/v1/evaluation/leakage-audit")
    assert r_la.status_code == 200
    assert r_la.json()["leakage_audits"]["voc_temporal_holdout"]["passed"] is True

    r_rep = client.get("/api/v1/evaluation/report")
    assert r_rep.status_code == 200
    assert "EVAL_REPORT" in r_rep.text
