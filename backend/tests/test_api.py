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

    r_seq_meta = client.get(f"/api/v1/sequences/jobs/{job_id}/sequences")
    assert r_seq_meta.status_code == 200
    assert r_seq_meta.json()["count"] == 7

    # Real multipart FASTA file upload via POST /sequences/analyze
    sample_fasta = (
        ">SYN_SPIKE_FRAG\n"
        "NITNLCPFGEVFNATRFASVYAWNRKRISNCVADYSVLYNSASFSTFKCYGVSPTKLNDLCFTNVYADSFVIRGDEVRQIAPGQTGKIADYNYKLPDDFTGCVIAWNSNNLDSKVGGNYNYLYRLFRKSNLKPFERDISTEIYQAGSTPCNGVEGFNCYFPLQSYGFQPTYGVGYQPYRVVVLSFELLHAPATVCGPKKSTNLVKNKCVNF\n"
    )
    r_up = client.post(
        "/api/v1/sequences/analyze",
        files={"file": ("rbd_test.fasta", sample_fasta.encode("utf-8"), "text/plain")},
        data={"neutralization_rate": "0.45", "horizon_hours": "96"},
    )
    assert r_up.status_code == 200
    assert r_up.json()["summary"]["total_records"] == 1
    assert r_up.json()["sequences"][0]["pathogen_match"] == "sars_cov_2_spike"


def test_analyze_text_valid_fasta_and_simulation_run_persistence() -> None:
    from app.bio.alignment import load_wuhan_spike_references

    _, ref_prot = load_wuhan_spike_references()
    rbd = list(ref_prot[330:531])
    rbd[501 - 331] = "Y"  # N501Y
    rbd[484 - 331] = "K"  # E484K
    r_txt = client.post(
        "/api/v1/sequences/analyze-text",
        json={
            "filename": "rbd_n501y_e484k.fasta",
            "fasta_content": f">RBD_N501Y_E484K\n{''.join(rbd)}\n",
        },
    )
    assert r_txt.status_code == 200
    assert r_txt.json()["sequences"][0]["classification"] == "threat"
    job_id = r_txt.json()["job_id"]

    r_sim = client.post(
        "/api/v1/simulation/run",
        json={
            "pathogen_profile": "sars_cov_2_spike",
            "receptor_affinity": 1.4,
            "neutralization_rate": 0.4,
            "antibody_escape": 0.3,
            "job_id": job_id,
        },
    )
    assert r_sim.status_code == 200
    sim_id = r_sim.json()["simulation_id"]

    r_runs = client.get(f"/api/v1/simulation/runs?job_id={job_id}")
    assert r_runs.status_code == 200
    assert any(run["id"] == sim_id for run in r_runs.json()["runs"])

    r_single = client.get(f"/api/v1/simulation/runs/{sim_id}")
    assert r_single.status_code == 200
    assert r_single.json()["id"] == sim_id

    r_missing = client.get("/api/v1/simulation/runs/nonexistent-sim-id")
    assert r_missing.status_code == 404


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

    r_rep_dl = client.get("/api/v1/evaluation/report?download=true")
    assert r_rep_dl.status_code == 200
    assert "attachment" in r_rep_dl.headers.get("content-disposition", "").lower()

    r_vuln = client.get("/api/v1/vulnerability/targets?top_n=6&mutated_sites=417,484,501")
    assert r_vuln.status_code == 200
    assert len(r_vuln.json()["target_regions"]) == 6

    r_audit = client.get("/api/v1/audit/logs?limit=10")
    assert r_audit.status_code == 200
    assert isinstance(r_audit.json()["logs"], list)

    r_ds = client.get("/api/v1/datasets")
    assert r_ds.status_code == 200
    assert r_ds.json()["count"] >= 20

    r_ev = client.get("/api/v1/evidence?limit=10")
    assert r_ev.status_code == 200
    assert r_ev.json()["count"] >= 1


def test_pathogen_identification_and_history_persistence() -> None:
    payload = {
        "name": "Test Henipavirus Isolate",
        "family": "Paramyxoviridae",
        "genome_type": "ssRNA-",
        "envelope": "enveloped",
        "primary_receptor": "EFNB2",
        "replication_site": "cytoplasm",
        "entry_route": "respiratory",
        "transmission_mode": "contact",
        "host_reservoir": "bat",
        "genome_length_kb": 18.2,
        "r0": 0.5,
        "incubation_days": 9.0,
    }
    r_id = client.post("/api/v1/pathogens/identify", json=payload)
    assert r_id.status_code == 200
    body = r_id.json()
    assert body["status"] == "ok"
    assert body["matches"][0]["id"] == "nipah"
    ident_id = body.get("identification_id")
    assert ident_id

    r_hist = client.get("/api/v1/pathogens/history?limit=10")
    assert r_hist.status_code == 200
    runs = r_hist.json()["runs"]
    matched = next((row for row in runs if row["id"] == ident_id), None)
    assert matched is not None
    assert matched["query_name"] == "Test Henipavirus Isolate"
    assert matched["top_match"] == "Nipah virus"
    assert matched["input"]["primary_receptor"] == "EFNB2"
    assert matched["result"]["matches"][0]["id"] == "nipah"
