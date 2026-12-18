# PATHOSCOPE Backend (MED-02)

Backend service for **MED-02: Predictive Pathogen Escape, Host-Entry & In-Body Tropism Simulator**.

## Architecture

- `app/core/` — Configuration (`config.py`), logging, temporal-split & leakage guards.
- `app/bio/` — Biopython FASTA parser/validator, nucleotide/protein auto-detection, codon translation, pairwise alignment, mutation calling, blind decoy vs threat separation, and bacterial AMR marker detection (NCBI NDARO).
- `app/ml/` — Strict pre-cutoff temporal holdout feature extraction (ESM2 `facebook/esm2_t6_8M_UR50D` + physicochemical + structural features), escape & viability model training, bacterial AMR classifier, and `EVAL_REPORT.md` evaluation generator.
- `app/tropism/` — Human Protein Atlas & GTEx organ-level receptor expression tables (`nasal`, `lung`, `gut`, `cns`, `liver`) and mutation-to-receptor affinity mapping.
- `app/simulation/` — SciPy (`solve_ivp`) coupled multi-compartment within-host pathogen & immune kinetics ODE engine.
- `app/vulnerability/` — Conserved low-escape vulnerability site detector, orthogonal epitope/drug combination planner, and `3Dmol.js` residue heatmap builder.
- `app/db/` — Database & storage abstraction supporting local SQLite (zero-config dev) and Supabase PostgreSQL + Storage (`supabase_schema.sql`).
- `app/api/` — FastAPI v1 routes for analysis, tropism, ODE simulation, conserved targets, temporal evaluation, and visualization payloads.

## Setup (No Docker)

```powershell
cd backend
uv venv .venv --python 3.12
.venv\Scripts\activate
uv pip install -e ".[dev]"
```

Copy `.env.example` to `.env` and optionally provide Supabase credentials (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`). If omitted, the backend automatically uses local SQLite (`storage/pathoscope.db`).

## Data Ingestion, Training & Evaluation

```powershell
python -m scripts.ingest_datasets
python -m scripts.train_and_evaluate
```

## Run API Server

```powershell
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Interactive OpenAPI docs: `http://localhost:8000/docs`
