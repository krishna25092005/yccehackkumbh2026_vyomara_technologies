# Product Requirements Document (PRD)
## PATHOSCOPE — MED-02: Predictive Pathogen Escape, Host-Entry & In-Body Tropism Simulator

**Version:** 1.0  
**Project Track:** MED-02 • MedTech • Pure Software  
**Team:** Vyomara Technologies (`krishna25092005/hackkumbh26_vyomara_technologies`)  
**Evaluation Core:** Pre-cutoff Temporal Holdout AUROC/Recall + Coupled Multi-Organ ODE Kinetics + Blind Mutant Decoy Separation  
**Budget Target:** ₹0 / \$0 (100% Free & Open-Source Stack)

---

## 1. Executive Summary & Strategic Scope

**PATHOSCOPE** is an end-to-end defensive computational surveillance, protein fitness/escape forecasting, host-receptor tropism mapping, and within-host mechanistic kinetics simulator built for the **MED-02** hackathon challenge.

### 1.1 Problem Statement (from MED-02 Brief)
> Forecast which viral or bacterial mutations escape antibodies or antibiotics while staying viable, and predict which organs the mutated pathogen will infect. Surveillance that waits for spread reacts too late, so the system must rank unseen mutations before an outbreak and link them to host-receptor tissue tropism.

### 1.2 Critical Reconciliation with `rough.md`
During initial ideation in `rough.md`, several great product/UX ideas were defined (the **PATHOSCOPE** brand, **3D Human Digital Twin**, **Evidence Timeline**, **Explainable AI**, **Zero Data Leakage Audit**, **Uncertainty Dashboard**, **Data Provenance Tracker**, and **One-Click Research Report**). However, `rough.md` also contained two conservative draft caveats that **MUST NOT** be implemented literally because they would trigger automatic MED-02 disqualifiers:

| Caveat in `rough.md` | Why It Fails MED-02 Rubric | Required PATHOSCOPE Implementation |
| --- | --- | --- |
| *"Restrict analysis only to already published mutation evidence"* | Triggers **Temporal Holdout failure (30 pts)** & **Blind Stage Gate failure** — unseen mutations and post-cutoff Variants of Concern cannot rely on post-cutoff literature lookups. | Train/calibrate **strictly on pre-cutoff data** (`T <= cutoff_date`) using **ESM-2 protein language model log-likelihoods + EVEscape structural/evolutionary priors + pre-cutoff DMS/AMR labels** to score *unseen* FASTA mutations prospectively. |
| *"Dummy demonstration data only for ODE compartment trends"* | Triggers **Hard Constraint Disqualifier #2**: *"Organ-spread curves that do not react quantitatively to live changes in receptor affinity or neutralization parameters fail the mechanistic kinetics check."* | Run a **real `scipy.integrate.solve_ivp` coupled 5-compartment ODE system** parameterized by mutation-induced receptor affinity shifts, HPA/GTEx receptor densities, and live neutralization/clearance sliders. |

**Scientific & Biosecurity Boundary (Preserved from `rough.md`):**  
PATHOSCOPE is strictly a **defensive surveillance, risk-ranking, and epidemiological/mechanistic simulation platform** built on public open-access datasets (EVEscape, Bloom Lab DMS, Nextstrain, NCBI NDARO, BV-BRC, Human Protein Atlas, GTEx). It evaluates submitted or surveillance FASTA sequences and identifies **conserved, low-escape therapeutic/vaccine vulnerability sites**; it never performs generative wet-lab construct optimization or gain-of-function design, and it explicitly communicates biological uncertainty and non-clinical scope disclaimers on every dashboard view.

---

## 2. 100-Point Judging Rubric & Hard-Constraint Traceability

### 2.1 Judging Rubric Mapping
| Criterion | Points | Target Features in PATHOSCOPE | Measurable Acceptance Criteria |
| --- | :---: | --- | --- |
| **1. Retrospective Time-Machine Accuracy** | **30** | Pre-cutoff ESM-2 + EVEscape + Pre-cutoff Calibrator + Bacterial AMR Pre-cutoff Classifier | AUROC > 0.75 (and strictly > 0.50 random baseline) on held-out post-cutoff VOCs (e.g., Omicron BA.1/BA.2 after `2021-10-31`) & DMS escape; Recall@Top-10% reported in `EVAL_REPORT.md`. |
| **2. Tropism Mapping & Organ Spread Kinetics** | **25** | HPA + GTEx receptor mapper -> 5-organ susceptibility weights -> Coupled `solve_ivp` ODE solver | Quantitative shift in organ peak viral load, time-to-peak, and AUC when receptor affinity ($K_d$) or neutralization ($\alpha_{\text{neut}}$) changes live (< 200 ms recompute). |
| **3. Conserved Vulnerability Identification** | **20** | Joint conservation + low-escape + structural accessibility + cross-clade durability scorer | Ranks conserved RBD/Spike or AMR target residues/pockets with low evolutionary entropy and high structural constraint, highlighted on `3Dmol.js`. |
| **4. Bioinformatics Pipeline & Zero Leakage** | **15** | Biopython `SeqIO` + reference alignment + SHA256 split manifests + Temporal Leak Auditor | Zero post-cutoff accessions in training/scaler/calibrator; blind mutant FASTA validation rejects malformed records and separates threats from neutral decoys. |
| **5. Interactive 3D Protein & Body Trajectory UX** | **10** | `3Dmol.js` escape heatmap + React Three Fiber 3D Human Organ Twin + Evidence Timeline | Clicking a mutation updates `3Dmol.js` residue view, highlights target organs on the 3D body, and updates live ODE trajectory charts. |
| **Total** | **100** | | |

### 2.2 Hard Constraints & Automatic Disqualifiers (Must-Pass Gates)
1. **HC-1 — Zero Post-Cutoff Data Leakage:** Any training, feature normalization (`StandardScaler`), hyperparameter tuning, or calibration using samples collected/published after `T_cutoff` invalidates the score.  
   *Mitigation:* Enforce a programmatic `TemporalGate` before model fit that hashes and logs `max(collection_date) <= T_cutoff` into `EVAL_REPORT.md` and blocks pipeline execution if violated.
2. **HC-2 — Live Quantitative ODE Responsiveness:** Organ curves must be solved numerically from coupled differential equations whose rate constants depend directly on receptor affinity, tissue expression, and neutralization parameters.  
   *Mitigation:* No hardcoded curves anywhere. Every slider drag triggers `/api/v1/simulate/ode` running `scipy.integrate.solve_ivp` and returns exact delta metrics ($\Delta\text{Peak}$, $\Delta\text{AUC}$, $\Delta t_{\text{peak}}$).
3. **HC-3 — Live Stage Blind Mutant FASTA Gate:** On stage, judges provide/upload an unseen blind FASTA mixing real escape/tropism variants with harmless neutral/synonymous decoys. The app must separate threats from decoys, update organ curves live, and pinpoint conserved target sites within the stage timebox.  
   *Mitigation:* Pre-cached local ESM-2 weights + pre-indexed reference embeddings allow scoring 50–200 blind FASTA sequences in **< 10 seconds on local CPU** (no internet or GPU required on stage).

---

## 3. Target Users & Core User Flows

### 3.1 Personas
1. **Bioinformatics / Genomic Surveillance Analyst:** Uploads newly sequenced FASTA batches (viral Spike/whole genome or bacterial AMR gene sequences), checks QC, and triages high-risk escape/AMR variants vs neutral background noise.
2. **Translational Virologist / Therapeutic Designer:** Inspects `3Dmol.js` protein escape heatmaps, cross-references conserved low-escape sites for durable mAb cocktails or antibiotics, and evaluates tissue tropism shifts across Nasal, Lung, Gut, CNS, and Liver.
3. **Hackathon Judge (Live Stage Evaluator):** Tests blind FASTA upload, inspects `EVAL_REPORT.md` temporal split proof, moves live receptor-affinity & neutralization sliders to verify ODE responsiveness, and evaluates 3D linkage UX.

### 3.2 End-to-End Live Stage Journey (3–4 Minutes)
1. **Pre-Cutoff Audit & Time-Machine Proof:** Show Evaluation Center with `T_cutoff = 2021-10-31` (Pre-Omicron), Zero-Leakage Audit checkmark, and real AUROC/Recall vs Random Baseline on post-cutoff Omicron/DMS holdout (`EVAL_REPORT.md`).
2. **Blind FASTA Upload (Sequence Lab):** Upload unseen blind FASTA mixing escape/tropism mutants + neutral decoys -> Biopython QC + reference diff -> instant ranked separation table (`Threat: Escape + Tropism Shift` vs `Neutral Decoy`) with ESM-2 viability & escape probabilities + uncertainty intervals.
3. **3D Molecular-to-Organ Linkage (Organ Explorer):** Select top-ranked threat mutation -> `3Dmol.js` zooms/highlights mutated residue + escape heatmap -> 3D Human Body Twin highlights shifted organs (e.g., Nasal/Upper Airway vs Deep Lung/Gut/CNS) using HPA + GTEx receptor expression cards.
4. **Live Mechanistic Kinetics (Simulation Lab):** Observe 5-compartment coupled ODE curves for selected variant -> drag **Receptor Affinity ($K_d$)** and **Neutralization Pressure ($\alpha$)** sliders -> curves quantitatively shift in real time with delta indicators.
5. **Conserved Vulnerability & Report Export:** Switch to Conserved Targets tab -> highlight mutation-constrained epitopes/drug pockets in `3Dmol.js` -> click **Export `EVAL_REPORT.md` & PDF**.

---

## 4. Functional Requirements & Module Specifications

### Module 1: Bioinformatics Pipeline & Sequence Lab
- **Inputs:**
  - Uploaded `.fasta` / `.fa` / `.fna` / `.faa` file (single or multi-FASTA, nucleotide or amino acid) via drag-and-drop or preset selector (including pre-built blind test fixtures).
  - Pathogen mode selector: **Viral Surface Protein (SARS-CoV-2 Spike / Influenza HA / HIV Env)** or **Bacterial AMR Locus (NCBI NDARO / BV-BRC)**.
- **Processing (`Biopython`):**
  1. Parse with `Bio.SeqIO`, validate alphabet (IUPAC DNA/Protein), length bounds, ambiguous residue ratio (`N`/`X` < 10%), and deduplicate identical accessions.
  2. Auto-detect nucleotide vs amino-acid FASTA; if nucleotide, identify Spike/RBD or target ORF and translate (`Bio.Seq.translate`) cleanly handling frame/stop warnings.
  3. Pairwise global/local alignment (`Bio.Align.PairwiseAligner`) against canonical reference (e.g., Wuhan-Hu-1 Spike `YP_009724390.1` / `NC_045512.2`).
  4. Extract exact mutation list (`wt_aa + pos + mut_aa`, e.g., `E484K`, `N501Y`, `K417N`, `P681R`, synonymous/silent SNPs, and benign passenger substitutions).
- **Outputs:** Validation summary card, per-sequence QC badges, extracted mutation matrix, and direct handoff to Module 2.

### Module 2: Escape, AMR & Viability Prediction Engine (Evidence & Scoring Engine)
To satisfy **both** prospective pre-cutoff accuracy and live blind FASTA decoy separation without leakage:

#### 2.1 Feature Engineering (100% Pre-Cutoff & Zero-Shot)
For each mutation $m = (a_{\text{wt}}, i, a_{\text{mut}})$ in a sequence $S$:
1. **Viability / Fitness Score ($F_{\text{ESM2}}(m)$):**
   - Computed using **ESM-2** (`fair-esm`: `esm2_t6_8M_UR50D` / `esm2_t12_35M_UR50D` on local CPU, or `esm2_t33_650M_UR50D` precomputed site-saturation tables from free Colab T4).
   - **Masked Marginal Score:**
     $$\Delta \ell_{\text{ESM2}}(m) = \log P(a_{\text{mut}} \mid S_{\setminus i}) - \log P(a_{\text{wt}} \mid S_{\setminus i})$$
   - Interpretation: Mutations with $\Delta \ell_{\text{ESM2}} \approx 0$ or $> -2.0$ preserve protein folding/expression (**Viable**); strongly negative values ($\ll -5.0$) indicate structural destabilization (**Non-viable / Lethal**).
2. **Structural Accessibility ($A_{\text{WCN}}(i)$ & $\text{RSA}(i)$):**
   - Derived purely from pre-cutoff static crystal/cryo-EM PDB structures (e.g., `6M0J` RBD-ACE2, `6VXX` Spike trimer) via Biopython `PDBParser` + Weighted Contact Number (WCN) and distance-to-receptor interface ($d_{\text{ACE2}}$). Surface-exposed antibody-accessible sites have low WCN / high solvent exposure.
3. **Physicochemical Dissimilarity ($D_{\text{chem}}(a_{\text{wt}}, a_{\text{mut}})$):**
   - Charge change ($\Delta q$), Kyte-Doolittle hydrophobicity shift ($\Delta H$), molecular weight/volume shift, and BLOSUM62 substitution distance (antibody binding disruption proxy).
4. **Pre-Cutoff Evolutionary Conservation ($C_{\text{pre}}(i)$):**
   - Shannon entropy $H(i)$ computed strictly across `collection_date <= T_cutoff` sequences from Nextstrain/EVEscape MSA.
5. **Bacterial AMR Mode (NCBI NDARO + BV-BRC):**
   - Exact/homolog match against pre-cutoff AMRFinderPlus catalog + ESM-2 embedding shift + k-mer/mutation logistic/GBDT classifier trained strictly on pre-cutoff BV-BRC MIC/SIR phenotypes (`Susceptible` vs `Resistant`), outputting probability of resistance per antibiotic class + viability proxy.

#### 2.2 Escape + Viability Composite Ranking & Blind Decoy Separation
- **Pre-Cutoff Calibrator:** Logistic Regression / Calibrated HistGradientBoosting trained **strictly** on pre-cutoff DMS/escape labels (`T <= T_cutoff`, e.g., pre-Omicron Wuhan/Alpha/Beta/Delta DMS & Nextstrain up to `2021-10-31`) using the 4 orthogonal feature groups above:
  $$P_{\text{escape}}(m) = \sigma(\beta_0 + \beta_1 \Delta \ell_{\text{ESM2}} + \beta_2 A_{\text{WCN}} + \beta_3 D_{\text{chem}} + \beta_4 C_{\text{pre}} + \beta_5 d_{\text{interface}})$$
- **Viable Escape Composite Score:**
  $$R_{\text{viable\_escape}}(m) = P_{\text{escape}}(m) \times \sigma\left(\frac{\Delta \ell_{\text{ESM2}}(m) - \tau_{\text{viable}}}{s}\right)$$
- **Sequence-Level Aggregation (for multi-mutation FASTA):** Combines additive/epistatic top-$k$ mutation escape risk, receptor-affinity shift, and minimum viability across mutations, with **bootstrap/ensemble epistemic uncertainty** ($\pm \sigma$).
- **Blind Decoy Classification Tiers (integrating `rough.md`):**
  - **High-Risk Escape / Tropism Variant:** High $R_{\text{viable\_escape}}$ and/or high $\Delta\text{Tropism}$, viable $\Delta\ell_{\text{ESM2}}$.
  - **Uncertain / Moderate Watch:** Borderline score or high ensemble variance (explicitly flagged in Uncertainty Dashboard).
  - **Neutral / Harmless Decoy:** Synonymous mutations ($\Delta\text{AA} = 0$), buried neutral/low-dissimilarity polymorphisms, or low-escape background variants.
- **Explainable AI + Provenance:** Every prediction renders SHAP-like feature contribution breakdown (Fitness vs Accessibility vs Dissimilarity vs Interface Proximity), source dataset version, cutoff date, and uncertainty badge.

### Module 3: Host-Receptor Tissue Tropism Mapping & 3D Organ Explorer
- **Target Organs (Mandatory 5 Compartments):**
  1. **Nasal** (Upper respiratory / nasal mucosa / olfactory epithelium)
  2. **Lung** (Lower respiratory / alveolar type II & bronchial epithelium)
  3. **Gut** (Small intestine / colon enterocytes)
  4. **CNS** (Brain cortex / olfactory bulb / neurovascular endothelium)
  5. **Liver** (Hepatocytes / intrahepatic cholangiocytes)
- **Host Receptor Datasets (Free Open Sources):**
  - **Human Protein Atlas (HPA)** `rna_tissue_consensus.tsv` (`nTPM`) + **GTEx v8** `gene_median_tpm.gct.gz` (`TPM`).
  - Curated multi-receptor matrix for viral/pathogen entry & priming factors: `ACE2`, `TMPRSS2`, `FURIN`, `NRP1`, `BSG` (CD147), `DPP4`, `ANPEP`, `CTSL` (plus sialic-acid/bacterial adhesin receptor proxies where applicable).
- **Mechanistic Tropism Mapping Function:**
  - Mutation receptor-affinity delta $\Delta A_r(S)$ (e.g., ACE2 binding shift $\Delta \log K_d$ predicted from pre-cutoff Bloom DMS + ESM-2 interface features, plus Furin/TMPRSS2 cleavage proxy such as P681H/R):
    $$\text{TropismScore}_i(S) = \sum_{r \in \mathcal{R}} w_r \cdot \tilde{E}_{i,r} \cdot \exp\big(\gamma_r \cdot \Delta A_r(S)\big)$$
    where $\tilde{E}_{i,r} \in [0,1]$ is log-normalized HPA/GTEx expression of receptor $r$ in organ $i$, and $w_r$ is mechanistic entry dependence weight.
  - Normalizes into per-organ entry rate multipliers $\beta_i(S)$ directly fed into Module 4's ODE solver!
- **3D Interactive Visualization (`rough.md` + MED-02 UX):**
  - **Left/Center Canvas:** Interactive **3D Human Body Digital Twin** (`React Three Fiber` + `Three.js`) with clickable, color-coded organ meshes (Nasal, Lung, Gut, CNS, Liver) glowing proportionally to `TropismScore` & peak ODE pathogen load.
  - **Coupled `3Dmol.js` Protein Structure Panel:** Synchronized 3D crystal structure (`6M0J` RBD+ACE2 or `6VXX` Spike trimer) showing mutation positions, residue-level escape heatmap, receptor-binding interface distance, and conserved vulnerability pockets.
  - **Evidence Timeline Slider (`rough.md`):** Lets user scrub pre-cutoff -> post-cutoff milestones and inspect how receptor tropism & lineage surveillance evidence evolved over time without contaminating model training.

### Module 4: Coupled Multi-Compartment ODE Simulation Lab
Implements a real-time **5-Compartment Coupled Host-Pathogen-Immune ODE System** solved with `scipy.integrate.solve_ivp` (method `RK45` / `Radau`, $t \in [0, 336]$ hours):

For each organ compartment $i \in \{1..5\}$ (**Nasal, Lung, Gut, CNS, Liver**), let:
- $T_i(t)$ = normalized susceptible target cell availability in organ $i$ ($T_i(0) = 1.0$)
- $I_i(t)$ = infected / colonized tissue fraction in organ $i$
- $V_i(t)$ = free pathogen load ($\log_{10}$ copies/mL or relative units) in organ $i$
- $A(t)$ = systemic neutralizing antibody / adaptive immune effector response

**Coupled Equations:**
$$\frac{dT_i}{dt} = \lambda_{\text{reg}, i}(1 - T_i) - \beta_{\text{eff}, i} \, T_i \, V_i$$
$$\frac{dI_i}{dt} = \beta_{\text{eff}, i} \, T_i \, V_i - \delta_i I_i$$
$$\frac{dV_i}{dt} = p_i \, v_{\text{viab}} \, I_i - c_i \, V_i - \alpha_{\text{neut}} (1 - \eta_{\text{escape}}) \, A(t) \, V_i + \sum_{j \neq i} M_{ji} V_j - \sum_{j \neq i} M_{ij} V_i$$
$$\frac{dA}{dt} = k_{\text{Ab}} \frac{\sum_i V_i}{K_m + \sum_i V_i} (1 - A) + r_{\text{mem}} A_{\text{pre}} - d_A A$$

Where:
- **Effective Organ Entry Rate:** $\beta_{\text{eff}, i} = \beta_0 \cdot \kappa_{\text{aff}} \cdot \text{TropismScore}_i(S)$ — responds directly to BOTH the variant's receptor binding affinity shift AND the live **Receptor Affinity Multiplier ($\kappa_{\text{aff}}$)** slider!
- **Immune Neutralization Coupling:** $\alpha_{\text{neut}} \cdot (1 - \eta_{\text{escape}})$ — responds directly to the variant's predicted escape score $\eta_{\text{escape}} \in [0, 0.95]$ AND the live **Neutralization / Antibody Pressure ($\alpha_{\text{neut}}$)** slider!
- **Viability Coupling:** $v_{\text{viab}} \in [0.05, 1.2]$ derived from ESM-2 fitness $\Delta\ell_{\text{ESM2}}$.
- **Inter-Organ Coupling Matrix $M_{ji}$:** Asymmetric physiological spillover (e.g., Nasal $\leftrightarrow$ Lung aspiration/airway transport, Nasal $\to$ CNS olfactory/BBB route, Lung $\to$ systemic $\to$ Gut/Liver/CNS hematogenous trafficking, modulated by vascular permeability).

**Mandatory Live Sliders ("What-If Simulation"):**
1. Receptor Affinity Multiplier ($\kappa_{\text{aff}} \in [0.2\times, 3.0\times]$)
2. Neutralization / Immune Pressure ($\alpha_{\text{neut}} \in [0.0, 2.5]$)
3. Pre-existing Antibody / Drug Titer ($A_{\text{pre}} \in [0.0, 1.0]$)
4. Mucociliary / Systemic Spillover Rate ($M_{\text{scale}} \in [0.1\times, 2.5\times]$)

**Quantitative Responsiveness Outputs:** Live multi-organ trajectory chart (Plotly/Recharts), peak viral load per organ, area-under-curve ($\text{AUC}_i$), time-to-peak, and explicit **Baseline (WT) vs Variant vs What-If Delta Badges** proving quantitative mechanistic response.

### Module 5: Conserved Low-Escape Vulnerability Identification
- **Goal (20 pts):** Pinpoint mutation-constrained residues/epitopes or bacterial drug targets where pathogen escape is structurally/evolutionarily penalized.
- **Vulnerability Score per Residue $p$:**
  $$\text{Durability}(p) = w_1 \cdot \big(1 - \overline{P_{\text{escape}}(p)}\big) + w_2 \cdot \text{Conservation}_{\text{pre}}(p) + w_3 \cdot \text{FitnessPenalty}_{\text{ESM2}}(p) + w_4 \cdot \text{Exposure}(p)$$
  - High `Conservation_pre`: Low Shannon entropy across pre-cutoff sequences.
  - High `FitnessPenalty_ESM2`: Most possible substitutions at site $p$ have deeply negative $\Delta\ell_{\text{ESM2}}$ (mutationally intolerant).
  - High `Exposure`: Accessible on protein surface (`6M0J`/`6VXX`) for antibodies or small-molecule pocket binding.
- **Outputs:** Ranked conserved target table, contiguous linear/conformational epitope clusters (e.g., conserved RBD core/stem helix sites or bacterial active-site targets), recommended **dual-site / cocktail combinations** (maximizing joint escape barrier), and one-click `3Dmol.js` structural highlight.

### Module 6: Temporal Evaluation Center & Zero-Leakage Audit (`EVAL_REPORT.md`)
- **Automated Retrospective Time-Machine:**
  - Predefined & reproducible temporal holdouts:
    - **Holdout A (SARS-CoV-2 Pre-Omicron -> Omicron/VOCs):** Train/calibrate `<= 2021-10-31`, evaluate unseen post-cutoff variants (Omicron BA.1, BA.2, BA.5, XBB) & Bloom Lab DMS escape ground truth.
    - **Holdout B (Viral Cross-Pathogen EVEscape Benchmark):** Influenza / HIV / Lassa / Nipah pre-cutoff conservation + DMS correlation.
    - **Holdout C (Bacterial AMR Temporal Split):** NCBI NDARO / BV-BRC genomes split by `collection_year <= 2020` (train) vs `> 2020` (holdout test).
- **Mandatory Metrics vs Baselines:**
  - **AUROC** (Area Under ROC Curve)
  - **PR-AUC** (Precision-Recall AUC, crucial for rare escape variants)
  - **Recall@Top-10% & Recall@Top-20%**
  - **Random Baseline** (AUROC $\approx 0.50$, Recall@10% $\approx 0.10$) + **Simple Conservation-Only Baseline**
- **Zero-Leakage Audit Checklist (Automated Verifier):**
  - Checks `max(train_date) < min(test_date)`
  - Verifies feature scalers/imputers fitted only on train split
  - Verifies zero sequence/mutation ID overlap between calibration set and holdout VOC set
  - Outputs SHA256 hashes of train/test manifests into `EVAL_REPORT.md`
- **One-Click Report Export:** Generates downloadable `EVAL_REPORT.md` + print-ready PDF containing metrics, ROC/PR curve snapshots, provenance citations, and scientific limitations.

---

## 5. System Architecture (100% Free, Local-First + Cloud-Ready)

```
┌────────────────────────────────────────────────────────────────────────┐
│                    FRONTEND (Next.js 15 + TypeScript)                  │
│  Tailwind CSS + shadcn/ui + React Three Fiber (3D Body) + 3Dmol.js     │
│  Plotly.js / Recharts (ODE, ROC/PR, Tropism) + PDF/Markdown Exporter   │
└─────────────────────────────────┬──────────────────────────────────────┘
                                  │ REST JSON / Multipart FASTA
                                  ▼
┌────────────────────────────────────────────────────────────────────────┐
│                     BACKEND API (Python 3.11 + FastAPI)                │
│  ┌─────────────────┐ ┌──────────────────┐ ┌──────────────────────────┐ │
│  │ Engine A:       │ │ Engine B:        │ │ Engine C:                │ │
│  │ Biopython QC +  │ │ ESM-2 + EVEscape │ │ HPA/GTEx Tropism +       │ │
│  │ Temporal Gate   │ │ + AMR Predictor  │ │ SciPy solve_ivp 5-Organ  │ │
│  └────────┬────────┘ └────────┬─────────┘ └────────────┬─────────────┘ │
│           └───────────────────┼────────────────────────┘               │
│                               ▼                                        │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │ Embedded Data Layer (Zero Config): DuckDB (DMS/GTEx/Nextstrain)  │  │
│  │ + SQLite (Runs, Audit Logs, Provenance) + Cached ESM-2 Weights   │  │
│  └──────────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```

### Key Architectural Decisions
- **Local-First Stage Resilience:** Runs completely offline on Windows 11 (16GB RAM CPU) using cached `esm2_t6_8M_UR50D` / `esm2_t12_35M_UR50D` + precomputed `esm2_t33_650M_UR50D` reference embeddings (generated once on free Google Colab T4 GPU). Zero dependency on external paid APIs or live stage internet!
- **Zero-Broker Async:** Uses FastAPI `BackgroundTasks` + SQLite/DuckDB instead of heavy local Redis/Celery installation on Windows (optional Redis/Celery only if horizontally scaled).

---

## 6. Core API Specification (FastAPI `/api/v1`)

| Method | Endpoint | Purpose | Key Payload / Response |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Health + cached model/dataset readiness check | Model names, cutoff config, dataset SHA256s |
| `POST` | `/api/v1/sequences/analyze` | Upload blind/test FASTA -> QC, align, extract mutations, score Escape+Viability, separate threats vs decoys | `multipart/form-data` FASTA -> ranked mutations, sequence classification (`THREAT` / `UNCERTAIN` / `DECOY`), uncertainty, provenance |
| `GET` | `/api/v1/tropism/organs` | Get HPA + GTEx receptor expression profile & variant-adjusted susceptibility across 5 organs | Query `?mutations=N501Y,E484K` -> Nasal/Lung/Gut/CNS/Liver receptor `nTPM`/`TPM` & `TropismScore` |
| `POST` | `/api/v1/simulate/ode` | Run coupled 5-compartment `solve_ivp` ODE simulation | `mutations`, `affinity_mult`, `neutralization`, `ab_titer`, `spillover_mult` -> 0–336h time series + baseline comparison deltas |
| `GET` | `/api/v1/vulnerabilities/conserved` | List conserved low-escape target sites & cocktail pairs | Pathogen + top $N$ sites, conservation, ESM-2 penalty, accessibility, PDB residue IDs |
| `POST` | `/api/v1/evaluate/temporal-holdout` | Execute temporal holdout evaluation + Leakage Audit & generate `EVAL_REPORT.md` | `cutoff_date`, `benchmark` -> AUROC, PR-AUC, Recall@K, random baseline, leakage audit status, markdown content |
| `GET` | `/api/v1/reports/eval.md` | Download latest `EVAL_REPORT.md` | `text/markdown` attachment |

---

## 7. Data Schema (SQLite + DuckDB)

- **SQLite (`data/pathoscope.db`):**
  - `analysis_runs(id, created_at, pathogen_mode, cutoff_date, fasta_sha256, sequence_count, threat_count, decoy_count, status)`
  - `mutation_predictions(id, run_id, sequence_id, mutation, escape_prob, viability_score, composite_risk, tropism_shift, tier, uncertainty, explanation_json)`
  - `temporal_audits(id, created_at, benchmark_name, cutoff_date, max_train_date, min_test_date, leakage_passed, auroc, pr_auc, recall_at_10pct, baseline_auroc, manifest_sha256, report_md)`
  - `provenance_registry(source_name, url, version_tag, downloaded_at, sha256, license_type)`
- **DuckDB (`data/bio_warehouse.duckdb`):**
  - `dms_benchmarks`: Bloom Lab RBD/Omicron DMS + EVEscape scores
  - `nextstrain_precutoff`: Filtered pre-cutoff clades, collection dates, mutation frequencies
  - `organ_receptors`: Normalized HPA (`nTPM`) + GTEx (`TPM`) tables for Nasal, Lung, Gut, CNS, Liver
  - `esm2_precomputed`: Precomputed `esm2_t33_650M_UR50D` masked-marginal log-likelihood matrix for reference Spike/HA/AMR proteins (for instant <50ms lookup + CPU fallback for novel multi-mutant contexts).

---

## 8. Non-Functional Requirements & Guardrails
- **Latency:**
  - Blind FASTA analysis (up to 100 sequences): **< 8 seconds** on 12-core CPU.
  - Live ODE slider update (`solve_ivp`): **< 150 ms** round-trip.
  - 3D Organ / `3Dmol.js` interaction: **60 fps** smooth WebGL rendering.
- **Reliability:** Graceful offline fallback if RCSB PDB CDN is unreachable (bundle `6M0J.pdb` and `6VXX.pdb` locally in `frontend/public/structures/`!).
- **Scientific Transparency:** Every ODE plot displays parameters/assumptions; every score includes confidence/uncertainty intervals and dataset provenance; explicit non-clinical/research-surveillance banner.

---

## 9. Hackathon Execution Plan & Team Split (4–5 Members)

| Role | Ownership | Key Deliverables |
| --- | --- | --- |
| **1. Team Lead / Systems Integrator** | Architecture, GitHub workflow, Temporal Audit Gate, `EVAL_REPORT.md` & live stage pitch | `TemporalGate`, end-to-end integration tests, live demo script & slides |
| **2. AI / ML Engineer** | ESM-2 Colab precompute + CPU scoring, EVEscape features, Pre-cutoff calibrator, Bacterial AMR classifier, AUROC/Recall eval | `escape_scorer.py`, `amr_scorer.py`, `temporal_eval.py`, `EVAL_REPORT.md` |
| **3. Bioinformatics & Kinetics Lead** | Biopython FASTA QC/alignment, HPA+GTEx receptor curation, SciPy `solve_ivp` 5-organ ODEs, Conserved site finder | `fasta_pipeline.py`, `tropism_mapper.py`, `ode_solver.py`, `vulnerability_finder.py` |
| **4. Frontend & 3D Visualization Lead** | Next.js App Router UI, `3Dmol.js` protein heatmap, React Three Fiber 3D Human Body Twin, Plotly ODE charts | All 6 dashboard views, interactive sliders, 1-click report export |
| **5. Backend & Data Engineer** | FastAPI endpoints, DuckDB/SQLite warehouse, dataset downloader scripts, provenance tracker | `main.py`, routers, `bio_warehouse.duckdb`, automated test suite |

*(For a 3-person team: merge Lead + Backend, and merge Bio + ML pipelines.)*

### 48-Hour Hackathon Sprint Plan
- **Hours 0–6 (Foundation & Data):** Run `scripts/download_free_datasets.py`, precompute `esm2_t33_650M` embeddings on free Google Colab T4, stand up FastAPI + Next.js skeleton + local PDB assets.
- **Hours 6–18 (Core Scientific Engines):** Build Biopython FASTA pipeline, strict `T_cutoff = 2021-10-31` temporal evaluation proving AUROC > baseline, coupled `solve_ivp` 5-organ ODE solver, conserved vulnerability ranker.
- **Hours 18–32 (Frontend & 3D Digital Twin):** Build Sequence Lab, Organ Explorer (React Three Fiber + `3Dmol.js`), Simulation Lab with live sliders, Evidence Center + Provenance + Uncertainty, Evaluation Center.
- **Hours 32–42 (Integration & Stress Test):** Test blind mutant FASTA fixtures (mixing Omicron/escape/tropism mutants with synonymous/neutral decoys), verify <150ms ODE slider response, verify zero leakage audit.
- **Hours 42–48 (Polish & Stage Rehearsal):** Generate final `EVAL_REPORT.md`, record backup demo video, rehearse 3-minute stage walkthrough with offline fallback enabled.
