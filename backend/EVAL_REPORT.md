# EVAL_REPORT — PATHOSCOPE (MED-02)

**Generated:** `2026-12-18T17:53:59.461936+00:00`  
**Temporal Cutoff Date (Strict Holdout Boundary):** `2021-10-31`  
**Protein Language Model:** `facebook/esm2_t6_8M_UR50D` (GPU-accelerated masked-marginal LLR + contextual embeddings)  
**Feature Count:** `40` strictly pre-cutoff / sequence-intrinsic features  

---

## 1. Zero-Leakage Temporal Split Audit

All training labels, scalers, and feature selectors were strictly restricted to pre-cutoff data (`<= 2021-10`). Post-cutoff Omicron VOC mutations and post-`2021-10` GISAID emergence surges (`2021-11` .. `2022-08`) were completely held out.

| Audit Check | Status | Detail |
|---|---|---|
| Disjoint Mutation Keys | `PASS` | Overlap count = `0` (`train=16980`, `holdout=3892`) |
| Forbidden Post-Cutoff Features in `X` | `PASS` | `[]` |
| Chronological Boundary | `PASS` | Pre-cutoff `2020-01..2021-10` vs Post-cutoff `2021-11..2022-08` |
| Train Split SHA-256 | — | `2c448ea07a5fb96bb2d6d5718b7577086d150c81d768647b36dff4f213847d90` |
| Holdout Split SHA-256 | — | `286acb0d780ea9a24ee4033e4698c1e223150cac71acea5194176214fa6d83ac` |

---

## 2. Retrospective Time-Machine Accuracy vs Random Mutation Baseline

### A. Temporal Future VOC & Post-Cutoff Surge Holdout (`N = 3892`, `87` positives / `3805` negatives)

| Metric | PATHOSCOPE Ensemble | Random Mutation Baseline (1,000 trials) | Gain Over Random |
|---|---:|---:|---:|
| **AUROC** | **0.8362** | 0.4998 ± 0.0304 | **+0.3364** |
| **Recall @ Top 10%** | **0.5632** | 0.1000 | **+0.4632** |
| **Recall @ Top 15%** | **0.6782** | 0.1489 | **+0.5293** |
| **Recall @ Top 20%** | **0.7241** | 0.1982 | **+0.5259** |
| **Recall @ 0.50** | **0.6092** | — | — |
| **AUPRC** | **0.3923** | 0.0224 | **+0.3699** |

### B. Post-Cutoff Bloom Lab DMS Antibody Escape Holdout (`N = 447` unseen RBD sites)
Trained solely on `early 2020 infection` sera DMS; evaluated on unseen RBD sites against post-cutoff Delta/Breakthrough/vaccine sera (`mut_escape >= 0.10`).

| Metric | PATHOSCOPE Ensemble | Random Mutation Baseline | Gain Over Random |
|---|---:|---:|---:|
| **AUROC** | **0.8107** | 0.4981 ± 0.0298 | **+0.3126** |
| **Recall @ 0.50** | **0.7857** | — | — |
| **Recall @ Top 10%** | **0.2571** | 0.1004 | **+0.1567** |
| **Recall @ Top 15%** | **0.3786** | 0.1496 | **+0.2290** |
| **Recall @ Top 20%** | **0.4929** | 0.1987 | **+0.2942** |
| **F1 @ 0.50** | **0.6197** | — | — |
| **AUPRC** | **0.6817** | 0.3132 | **+0.3685** |

### C. Biophysical Viability & Receptor Affinity Generalization (`N = 773` unseen Starr 2020 RBD sites)
- **Viable vs Lethal Folding AUROC:** `0.8414`
- **Expression (Viability) Pearson r / Spearman rho:** `0.6933` / `0.6868`
- **ACE2 Binding Affinity Shift Pearson r / Spearman rho:** `0.5366` / `0.5206`

### D. Bacterial AMR Point-Mutation Holdout (NCBI NDARO, unseen protein-group split, `N = 87`)
- **AUROC:** `0.7143` vs Random Baseline `0.4960` (**+0.2183**)
- **Recall @ Top 10%:** `0.1613` vs Random `0.1015` (**+0.0598**)
- **Recall @ Top 20%:** `0.2903` vs Random `0.1940` (**+0.0963**)
- **Recall @ Top 25%:** `0.3871` vs Random `0.2494` (**+0.1377**)

---

## 3. Blind Mutant FASTA Threat vs Neutral Decoy Gate

Verified on `backend/data/curated/sample_blind_test.fasta` (opaque headers; scored purely from aligned sequence mutations):

| Record ID | Pathogen Match | Classification | Escape / AMR Risk | Viability | Affinity Mult |
|---|---|---|---:|---:|---:|
| `SAMPLE_ALPHA_01` | `sars_cov_2_spike` | `threat` | 0.9900 | 0.8683 | 1.0542x |
| `SAMPLE_ALPHA_02` | `sars_cov_2_spike` | `threat` | 0.9670 | 0.8663 | 1.0050x |
| `SAMPLE_BETA_03` | `sars_cov_2_spike` | `neutral_decoy` | 0.0200 | 0.9800 | 1.0000x |
| `SAMPLE_BETA_04` | `sars_cov_2_spike` | `neutral_decoy` | 0.0462 | 0.7684 | 1.0000x |
| `SAMPLE_GAMMA_05` | `sars_cov_2_spike` | `non_viable` | 0.0500 | 0.0400 | 0.2500x |
| `SAMPLE_BAC_06` | `bacterial_amr` | `threat` | 0.9533 | 0.9000 | 1.0000x |
| `SAMPLE_BAC_07` | `bacterial_amr` | `neutral_decoy` | 0.0300 | 0.9500 | 1.0000x |

---

## 4. Mechanistic Coupled Multi-Organ ODE Sensitivity Verification

Solved via `scipy.integrate.solve_ivp` (`RK45`, 168h horizon) across `nasal`, `lung`, `gut`, `cns`, and `liver` using Human Protein Atlas + GTEx + HPA IHC expression weights:

| Scenario | Receptor Affinity | Neutralization Rate | Total Systemic AUC | Dominant Organ | Lung Peak | Nasal Peak |
|---|---:|---:|---:|---|---:|---:|
| Baseline (`escape=0.20`) | 1.0x | 0.35 /hr | **125.2227** | `lung` | 1.7042 | 1.5234 |
| Elevated Affinity (`2.0x`) | 2.0x | 0.35 /hr | **190.0478** | `lung` | 2.1114 | 1.8845 |
| Strong Neutralization (`1.20/hr`) | 1.0x | 1.20 /hr | **28.1387** | `nasal` | 0.4917 | 0.6101 |

---

## 5. Conserved Low-Escape Vulnerability Targets

Top-20% conserved vulnerability sites exhibited **0.0118** Omicron mutation hit rate vs **0.0354** on non-conserved sites (and **61616.2** vs **157801.2** post-cutoff GISAID mutation count).

| Domain | Site Range | Conserved Motif | Vulnerability | Conservation | Mean Pred Escape |
|---|---|---|---:|---:|---:|
| `HR1` | `961-975` | `TLVKQLSSNFGAISS` | 0.6322 | 0.5356 | 0.0034 |
| `S2_Linker` | `991-1005` | `VQIDRLITGRLQSLQ` | 0.6243 | 0.5189 | 0.0023 |
| `HR2` | `1181-1195` | `KEIDRLNEVAKNLNE` | 0.5870 | 0.4067 | 0.0053 |
| `FP` | `796-810` | `DFGGFNFSQILPDPS` | 0.5592 | 0.3790 | 0.0031 |
| `RBD_Core` | `421-435` | `YNYKLPDDFTGCVIA` | 0.5372 | 0.4249 | 0.3824 |
| `SD1_SD2` | `586-600` | `DITPCSFGGVSVITP` | 0.5061 | 0.4373 | 0.0072 |

---

## 6. Top Feature Importances (XGBoost Escape Component)

| Feature | Importance |
|---|---:|
| `is_s2` | 0.3695 |
| `site_norm` | 0.1567 |
| `is_furin` | 0.0733 |
| `ab_footprint_count` | 0.0269 |
| `esm2_pca_0` | 0.0269 |
| `is_rbm` | 0.0257 |
| `is_ntd` | 0.0241 |
| `blsm62_diff` | 0.0234 |
| `is_rbd` | 0.0192 |
| `accessibility_wcn` | 0.0160 |
| `fitness_eve` | 0.0138 |
| `ab_footprint_fraction` | 0.0135 |

---

## 7. Dataset Provenance & Limitations

- **Curated Datasets:** EVEscape (`full_spike_evescape.csv`, `single_mutant_count_by_month.csv`, `Starr2020_rbd_bind_expr.csv`, `aggregate_raw_data_strains.csv`, `sars2_spike_antibody_footprints.csv`, `Beguir_etal_2023_BioNtech_TableS5.csv` — `24187` Spike single mutations across `1273` sites), Bloom Lab Escape Calculator (`escape.csv`), NCBI `NC_045512.2`, RCSB PDB (`6M0J`, `6VXX`), Human Protein Atlas v24 (`95` organ-receptor entries across 5 organs), and NCBI NDARO AMRFinderPlus (`1534` AMR point mutations, `10261` catalog alleles).
- **Known Limitations:**
  1. Host receptor expression indicates entry-context susceptibility rather than direct clinical severity diagnosis.
  2. Within-host ODE dynamics represent normalized compartment pathogen burden under idealized target-cell limitation rather than calibrated patient clinical viral loads.
  3. Non-RBD Spike substitutions lack exhaustive DMS expression scans, so non-RBD viability falls back on ESM2 masked-marginal likelihood and structural conservation priors.
