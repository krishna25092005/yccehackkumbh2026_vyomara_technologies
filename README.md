# PATHOSCOPE (MED-02)

**Predictive Pathogen Escape, Host-Entry & In-Body Tropism Simulator**

Built for **YCCE HackKumbh 2026** by **Vyomara Technologies**.

## Repository Structure

- `backend/` — FastAPI application, Biopython sequence & decoy analysis pipeline (SARS-CoV-2 Spike, Influenza HA, Nipah G, Lassa GPC, NCBI NDARO bacterial AMR), ESM2 + temporal-holdout escape/AMR ML engine, HPA/GTEx organ tropism mapper, SciPy coupled multi-compartment ODE simulator, conserved vulnerability & 3Dmol.js target finder, optional NVIDIA BioNeMo NIM (`DiffDock` & `GenMol`), Supabase JWKS auth + 9-table persistence, and automated `EVAL_REPORT.md` generation.
- `frontend/` — React + Vite + TypeScript + Tailwind + Motion + Recharts + Three.js + 3Dmol.js scientific web dashboard inspired by the Vyomara Swasth design system.

## Quickstart

### Backend

See [`backend/README.md`](backend/README.md) for setup, model training, evaluation, and API documentation.

```powershell
cd backend
.\.venv\Scripts\activate
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open `http://127.0.0.1:5173` (Vite proxies `/api` to `http://127.0.0.1:8000`).
