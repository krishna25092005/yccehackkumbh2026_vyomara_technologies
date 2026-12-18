# PATHOSCOPE — MED-02: Predictive Pathogen Escape, Host-Entry & In-Body Tropism Simulator

> **MedTech • Pure Software • 100% Free & Open-Source Stack (₹0 / $0)**  
> **Team:** Vyomara Technologies (`hackkumbh26_vyomara_technologies`)

PATHOSCOPE is a defensive computational surveillance and mechanistic kinetics simulator built for the **MED-02** challenge. It forecasts whether unseen viral or bacterial mutations escape immune neutralization or antibiotics while remaining viable, maps surface-protein binding shifts onto human host-receptor tissue expression (**Nasal, Lung, Gut, CNS, Liver**), solves coupled 5-compartment within-host ODEs (`scipy.integrate.solve_ivp`), pinpoints conserved low-escape target sites, and proves strict **zero-leakage pre-cutoff temporal holdout** performance in `EVAL_REPORT.md`.

---

## Documentation & Blueprints
- **[PRD.md](./PRD.md)** — Complete Product Requirements Document, MED-02 100-point rubric traceability, mathematical/ML specs, API contracts, database schema, and live stage demo flow.
- **[FREE_TECH_STACK.md](./FREE_TECH_STACK.md)** — Complete zero-cost tech stack, verified public dataset URLs, free GPU compute workflow (Google Colab T4), offline stage survival setup, and Windows quickstart.
- **[EVAL_REPORT.template.md](./EVAL_REPORT.template.md)** — Automated temporal holdout & zero-leakage evaluation report schema.

---

## Quickstart (Windows 11 • Zero Paid Tools • No Docker Needed)

### 1. Create Python Virtual Environment & Verify Tools
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install -r backend\requirements.txt
python scripts\verify_free_env.py
```

### 2. Download Free Public Datasets (HPA, GTEx, Bloom DMS, EVEscape, Nextstrain, RCSB PDB, NCBI AMR)
```powershell
# Core benchmark pack (~25 MB total, fast download):
python scripts\download_free_datasets.py --preset core

# Full benchmark pack (adds 71 MB Bloom Lab Ab escape CSV + BV-BRC AMR sample):
python scripts\download_free_datasets.py --preset full
```

### 3. Optional: Precompute High-Accuracy `esm2_t33_650M_UR50D` on Free Google Colab T4
Upload or run `scripts/colab_precompute_esm2.py` inside a free Google Colab T4 notebook to generate precomputed masked-marginal site scores (`data/processed/esm2_650m_rbd_scores.csv`), while local CPU uses `esm2_t6_8M_UR50D` / `esm2_t12_35M_UR50D` for live unseen sequences.

### 4. Install Frontend Dependencies
```powershell
cd frontend
npm install
```

---

## MED-02 100-Point Judging Rubric Coverage
| Criterion | Points | PATHOSCOPE Capability |
| --- | :---: | --- |
| Retrospective Time-Machine Accuracy | 30 | Strict `T_cutoff` pre-Omicron & AMR temporal holdouts (`AUROC` / `Recall` vs random baseline) |
| Tropism Mapping & Organ Spread Kinetics | 25 | HPA + GTEx 5-organ mapping + live `scipy.integrate.solve_ivp` ODEs reacting to affinity & neutralization |
| Conserved Vulnerability Identification | 20 | Low-escape + conserved + surface-accessible target & cocktail site finder |
| Bioinformatics Pipeline & Zero Leakage | 15 | Biopython `SeqIO`/alignment QC + SHA256 temporal leak gate + blind decoy separation |
| Interactive 3D Protein & Body Trajectory UX | 10 | Synchronized `3Dmol.js` escape heatmap + React Three Fiber 3D Human Body Digital Twin |
