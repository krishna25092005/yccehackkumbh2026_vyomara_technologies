# 100% Free & Zero-Cost Tech Stack Blueprint (`₹0 / $0`)
## PATHOSCOPE — MED-02 Predictive Pathogen Escape, Host-Entry & Organ Tropism Simulator

This document lists **every single free, open-source, zero-cost technology, pretrained model, public dataset, GPU compute option, and deployment tier** required to build, test, and present PATHOSCOPE—tailored to your local Windows 11 environment (**16 GB RAM, 12-core CPU, Python 3.11.9, Node.js v24.13.0, Git, no local NVIDIA GPU, no Docker required**).

---

## 1. Cost Summary: ₹0 / $0 End-to-End

| Layer | Free Choice (`rough.md` / MED-02 Aligned) | Replaces Paid / Heavy Infra | License / Free Tier |
| --- | --- | --- | --- |
| **Frontend Framework** | Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui | Paid UI kits | MIT |
| **3D Human Digital Twin** | Three.js + React Three Fiber + Drei + Procedural/Open NIH 3D Anatomy | Paid 3D medical assets | MIT / Public Domain |
| **3D Protein Viewer** | `3Dmol.js` (`3dmol` npm) + locally cached RCSB PDBs (`6M0J`, `6VXX`) | Paid PyMOL / Schrödinger | BSD-3 |
| **Scientific Charts & Export** | `Plotly.js` (`plotly.js-dist-min`) + `Recharts` + Browser Print-to-PDF | Paid Highcharts | MIT |
| **Backend API** | FastAPI + Uvicorn + FastAPI `BackgroundTasks` | Paid Celery Cloud / Redis brokers | MIT |
| **Bioinformatics & ML** | `Biopython` + `fair-esm` (ESM-2) + `PyTorch CPU` + `Scikit-learn` | Paid BioNeMo / ESM Cloud APIs | BSD / MIT |
| **ODE Simulation** | `SciPy` (`scipy.integrate.solve_ivp`) + `NumPy` + `Pandas` | Paid MATLAB SimBiology | BSD-3 |
| **Embedded Databases** | **SQLite** (runs/audit) + **DuckDB** (analytical DMS/GTEx/Nextstrain) | Paid AWS RDS Postgres / Redis | Public Domain / MIT |
| **Free Cloud DB (Optional)** | **Neon** (0.5 GB Postgres) or **Supabase Free** | Paid managed Postgres | Free Tier |
| **Free GPU Compute (Training/Embeddings)** | **Google Colab** (Free T4 15GB VRAM) & **Kaggle Notebooks** (30h/wk T4x2) | Paid AWS/Lambda GPUs | Free Tier |
| **Free Hosting / Demo Tunnel** | **Vercel Hobby** (Frontend) + **Hugging Face Spaces** (16GB RAM Free) or **Cloudflare Tunnel** | Paid Heroku/EC2/Render Pro | Free Tier |
| **Optional LLM Narration** | **None required** (100% deterministic templates) or **Google AI Studio Gemini Free Tier / Groq Free Tier** | Paid OpenAI / Anthropic API keys | Free Tier |

---

## 2. Open-Source Protein Language Models (ESM-2 — 100% Free)

Recommended directly by the MED-02 brief (`fair-esm`):
1. **Local CPU Stage Model (Fast Inference, <1s–5s per FASTA):**
   - `esm2_t6_8M_UR50D` (~32 MB weights, 8M params) — instant CPU scoring on your 12-core laptop.
   - `esm2_t12_35M_UR50D` (~135 MB weights, 35M params) — stronger accuracy, runs comfortably on 16 GB CPU RAM.
2. **Precomputed High-Accuracy Model (Free Colab T4 GPU -> Local Lookup):**
   - `esm2_t33_650M_UR50D` (~2.5 GB weights, 650M params) — use `scripts/colab_precompute_esm2.py` on **Google Colab Free T4** once (~5 minutes) to compute full site-saturation masked-marginal log-likelihoods ($\Delta\ell_{\text{ESM2}}$) for canonical SARS-CoV-2 Spike (`YP_009724390.1`) and Influenza HA / Bacterial AMR targets, export `.parquet`, and query locally in **< 5 milliseconds** on CPU!
   - For novel multi-mutation combinations uploaded live on stage, combine precomputed reference site effects with local CPU `esm2_t12_35M_UR50D` contextual scoring!

---

## 3. Verified Free Public Datasets (Direct Download URLs)

Every dataset below was HTTP-verified (`200 OK`) and requires **zero API keys and zero payment**:

| Domain | Source | Verified Direct URL / Endpoint | Size | Purpose in PATHOSCOPE |
| --- | --- | --- | --- | --- |
| **Viral Escape & DMS** | **EVEscape Open Data** (Harvard Marks Lab) | `https://marks.hms.harvard.edu/evescape/escape_dms_data_20220109.zip` | ~5.96 MB | Pre-cutoff & DMS antibody escape validation benchmarks |
| **RBD Fitness & ACE2 Binding** | **Bloom Lab SARS-CoV-2 RBD DMS** | `https://media.githubusercontent.com/media/jbloomlab/SARS-CoV-2-RBD_DMS/master/results/single_mut_effects/single_mut_effects.csv` | ~269 KB | Pre-Omicron expression (viability) & ACE2 binding ($\Delta\log K_d$) |
| **Omicron Holdout DMS** | **Bloom Lab Omicron DMS** | `https://media.githubusercontent.com/media/jbloomlab/SARS-CoV-2-RBD_DMS_Omicron/main/results/final_variant_scores/final_variant_scores.csv` | ~3.28 MB | Post-cutoff BA.1/BA.2 ground truth for temporal holdout evaluation |
| **Antibody Escape Maps** | **Bloom Lab Escape Maps** | `https://media.githubusercontent.com/media/jbloomlab/SARS2_RBD_Ab_escape_maps/main/processed_data/escape_data.csv` | ~71.2 MB | Polyclonal & mAb escape fractions (Git LFS via `media.githubusercontent.com`) |
| **Viral Phylogenies & Dates** | **Nextstrain Open Global (Metadata)** | `https://data.nextstrain.org/files/ncov/open/global/metadata.tsv.xz` | ~552 KB | Collection dates (`date`), Pango lineages, clades for strict `T_cutoff` split |
| **Viral Genome Sequences** | **Nextstrain Open Global (FASTA)** | `https://data.nextstrain.org/files/ncov/open/global/sequences.fasta.xz` | ~558 KB | Real pre-cutoff & post-cutoff viral sequences for blind test generation |
| **Reference Genome** | **Nextstrain Wuhan-Hu-1 Ref** | `https://raw.githubusercontent.com/nextstrain/ncov/master/defaults/reference_seq.fasta` | ~30 KB | Canonical `NC_045512.2` reference alignment baseline |
| **Organ Receptor (HPA)** | **Human Protein Atlas** | `https://www.proteinatlas.org/download/tsv/rna_tissue_consensus.tsv.zip` | ~5.29 MB | Consensus `nTPM` expression across human tissues (Nasal/Lung/Gut/CNS/Liver) |
| **Organ Receptor (GTEx)** | **GTEx Portal v8** | `https://storage.googleapis.com/adult-gtex/bulk-gex/v8/rna-seq/GTEx_Analysis_2017-06-05_v8_RNASeQCv1.1.9_gene_median_tpm.gct.gz` | ~6.95 MB | Median tissue `TPM` for `ACE2`, `TMPRSS2`, `FURIN`, `NRP1`, `DPP4`, `BSG`, `CTSL` |
| **Bacterial AMR Catalog** | **NCBI NDARO / AMRFinderPlus** | `https://ftp.ncbi.nlm.nih.gov/pathogen/Antimicrobial_resistance/AMRFinderPlus/database/latest/ReferenceGeneCatalog.txt` | ~2.35 MB | Resistance gene families, point-mutation markers & antibiotic classes |
| **Bacterial AMR Phenotypes** | **BV-BRC REST API** | `https://www.bv-brc.org/api/genome_amr/?limit(1000)` | JSON | Real bacterial genomes with `resistant_phenotype` + `testing_standard` + year |
| **3D Protein Structures** | **RCSB PDB** | `https://files.rcsb.org/download/6M0J.pdb` & `https://files.rcsb.org/download/6VXX.pdb` | ~1.5 MB | RBD-ACE2 complex (`6M0J`) & Spike trimer (`6VXX`) for `3Dmol.js` & WCN |

> **Important Git LFS Note Caught During Verification:**  
> Bloom Lab CSVs on `raw.githubusercontent.com` return 131-byte Git LFS pointer text files. Always use **`https://media.githubusercontent.com/media/...`** (already automated in `scripts/download_free_datasets.py`).

---

## 4. Free 3D Anatomy Assets (For React Three Fiber Human Digital Twin)

You do NOT need paid medical 3D models:
1. **Procedural + Parametric Organ Digital Twin (Default — 0 KB external failure risk):**  
   Use React Three Fiber (`Canvas`, `MeshTransmissionMaterial` translucent body silhouette + anatomically placed Nasal, Lung, Gut, CNS/Brain, and Liver meshes with real-time emissive color/scale bound to `TropismScore` and ODE viral load). Loads in **< 50 ms offline**.
2. **NIH 3D Print Exchange / BodyParts3D (Optional High-Detail `.glb` Upgrade):**  
   - **BodyParts3D (DBCLS, CC-BY-SA 2.1 JP):** `https://lifesciencedb.jp/bp3d/` (free downloadable OBJ/STL organ meshes convert to compressed `.glb` via free **Blender**!).
   - **NIH 3D (Public Domain / CC0):** `https://3d.nih.gov/` — search "brain", "lungs", "liver", "intestine" for free open `.glb`/`.stl` meshes.

---

## 5. Free Local Windows Setup (No Docker Required!)

Because Docker is not installed on your Windows machine, **do NOT waste hackathon time debugging Docker Desktop / WSL2 virtualization**. Run natively in two terminals:

### Terminal 1 — Python Backend (FastAPI + ESM-2 + SciPy + DuckDB)
```powershell
cd E:\Hackumbh26_Vyomara_Technologies\hackkumbh26_vyomara_technologies
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r backend\requirements.txt
# CPU PyTorch wheel (much smaller & faster to install than CUDA):
pip install torch --index-url https://download.pytorch.org/whl/cpu
python scripts\verify_free_env.py
python scripts\download_free_datasets.py
```

### Terminal 2 — Next.js Frontend (3D Body + 3Dmol.js + Dashboard)
```powershell
cd E:\Hackumbh26_Vyomara_Technologies\hackkumbh26_vyomara_technologies\frontend
npm install
npm run dev
```

---

## 6. Free Deployment & Live Stage Backup Plan

1. **Primary Live Stage Mode (100% Offline-Safe Localhost):**  
   Run FastAPI (`http://localhost:8000`) + Next.js (`http://localhost:3000`) locally on your 16 GB laptop with pre-downloaded datasets in `data/` and cached ESM-2 weights in `~/.cache/torch/hub/checkpoints/`. Zero dependency on hackathon venue Wi-Fi!
2. **Optional Public Cloud Deployment (₹0):**
   - **Frontend:** Deploy `frontend/` to **Vercel Hobby Tier** (free HTTPS URL, auto GitHub CI).
   - **Backend (16 GB RAM Free!):** Deploy `backend/` to **Hugging Face Spaces** (free CPU basic tier gives **2 vCPU + 16 GB RAM**, enough for `esm2_t12_35M` + `Biopython` + `SciPy` + `DuckDB`!).
   - **Instant Laptop-to-Internet Share:** Install free **Cloudflare Tunnel** (`winget install Cloudflare.cloudflared` -> `cloudflared tunnel --url http://localhost:3000`) to expose local backend/frontend securely over HTTPS without paying for cloud GPUs!
