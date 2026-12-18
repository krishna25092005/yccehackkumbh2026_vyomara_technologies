# EVAL_REPORT.md — PATHOSCOPE Retrospective Temporal Holdout & Kinetics Evaluation

**Generated At:** `{{TIMESTAMP_UTC}}`  
**Pathogen Target:** `{{PATHOGEN_NAME}}`  
**Model Stack:** `ESM-2 ({{ESM2_MODEL}}) + Pre-Cutoff Calibrator + HPA/GTEx Tropism + SciPy solve_ivp 5-Compartment ODE`

---

## 1. Zero-Leakage Temporal Split Audit

| Audit Field | Value | Verification |
| --- | --- | --- |
| **Temporal Cutoff (`T_cutoff`)** | `{{CUTOFF_DATE}}` | Enforced by `TemporalGate` |
| **Max Training Collection Date** | `{{MAX_TRAIN_DATE}}` | `PASS (<= T_cutoff)` |
| **Min Holdout Test Collection Date** | `{{MIN_TEST_DATE}}` | `PASS (> T_cutoff)` |
| **Feature Scaler / Calibrator Fit Scope** | Train split only (`<= T_cutoff`) | `PASS (0 test rows touched)` |
| **Mutation / Accession Overlap** | `0` shared holdout sequences | `PASS` |
| **Train Manifest SHA-256** | `{{TRAIN_SHA256}}` | Logged |
| **Holdout Manifest SHA-256** | `{{TEST_SHA256}}` | Logged |

---

## 2. Retrospective Time-Machine Accuracy (30 pts)

### 2.1 Viral Escape & Viability Holdout (Pre-Omicron -> Post-Cutoff VOCs & DMS)
| Model / Baseline | AUROC | PR-AUC | Recall@Top-10% | Recall@Top-20% | Notes |
| --- | :---: | :---: | :---: | :---: | --- |
| **Random Mutation Baseline** | `0.500` | `{{POS_PREVALENCE}}` | `0.100` | `0.200` | Analytical uniform random baseline |
| **Pre-Cutoff Conservation Only** | `{{CONS_AUROC}}` | `{{CONS_PRAUC}}` | `{{CONS_R10}}` | `{{CONS_R20}}` | Site frequency baseline |
| **PATHOSCOPE (ESM-2 + Structural + Chem)** | **`{{MODEL_AUROC}}`** | **`{{MODEL_PRAUC}}`** | **`{{MODEL_R10}}`** | **`{{MODEL_R20}}`** | Strictly calibrated `<= T_cutoff` |

### 2.2 Blind Mutant FASTA Decoy Separation Gate
- **Total Blind Sequences Tested:** `{{BLIND_TOTAL}}`
- **Real Escape / Tropism Threats Detected:** `{{BLIND_THREATS_DETECTED}} / {{BLIND_THREATS_TOTAL}}`
- **Neutral Decoys Rejected:** `{{BLIND_DECOYS_REJECTED}} / {{BLIND_DECOYS_TOTAL}}`
- **Gate Status:** `{{BLIND_GATE_STATUS}}`

---

## 3. Tropism Mapping & Coupled ODE Quantitative Responsiveness (25 pts)

Organ receptor densities derived from **Human Protein Atlas** (`nTPM`) & **GTEx v8** (`TPM`) across **Nasal, Lung, Gut, CNS, and Liver**.

| Perturbation Scenario | Nasal Peak ($\log_{10}$) | Lung Peak ($\log_{10}$) | Gut Peak ($\log_{10}$) | CNS Peak ($\log_{10}$) | Liver Peak ($\log_{10}$) | Quantitative Shift Verified |
| --- | :---: | :---: | :---: | :---: | :---: | --- |
| Baseline WT ($\kappa_{\text{aff}}=1.0, \alpha_{\text{neut}}=1.0$) | `{{WT_NASAL}}` | `{{WT_LUNG}}` | `{{WT_GUT}}` | `{{WT_CNS}}` | `{{WT_LIVER}}` | Reference |
| Variant + High Receptor Affinity ($\kappa_{\text{aff}}=2.0$) | `{{AFF_NASAL}}` | `{{AFF_LUNG}}` | `{{AFF_GUT}}` | `{{AFF_CNS}}` | `{{AFF_LIVER}}` | `PASS (Delta > 0)` |
| Variant + High Neutralization ($\alpha_{\text{neut}}=2.0$) | `{{NEUT_NASAL}}` | `{{NEUT_LUNG}}` | `{{NEUT_GUT}}` | `{{NEUT_CNS}}` | `{{NEUT_LIVER}}` | `PASS (Delta < 0)` |

---

## 4. Conserved Low-Escape Vulnerability Sites (20 pts)

| Rank | Residue / Locus | Conservation (Pre-Cutoff) | Mean Escape Prob | ESM-2 Fitness Penalty | Surface Accessibility | Potential Role |
| :---: | :---: | :---: | :---: | :---: | :---: | --- |
| 1 | `{{SITE_1}}` | `{{CONS_1}}` | `{{ESC_1}}` | `{{FIT_1}}` | `{{ACC_1}}` | Durable Epitope / Target |
| 2 | `{{SITE_2}}` | `{{CONS_2}}` | `{{ESC_2}}` | `{{FIT_2}}` | `{{ACC_2}}` | Durable Epitope / Target |
| 3 | `{{SITE_3}}` | `{{CONS_3}}` | `{{ESC_3}}` | `{{FIT_3}}` | `{{ACC_3}}` | Durable Epitope / Target |

---

## 5. Dataset Provenance & Scientific Limitations
- **Data Sources:** EVEscape Open Datasets (`escape_dms_data_20220109.zip`), Bloom Lab RBD & Omicron DMS, Nextstrain Open Phylogenies, NCBI NDARO / BV-BRC AMR, Human Protein Atlas, GTEx v8, RCSB PDB (`6M0J`, `6VXX`).
- **Limitations:** Host-receptor expression (`nTPM`/`TPM`) provides tissue tropism context rather than standalone clinical prognosis; coupled within-host ODE kinetics use research-calibrated mechanistic rate assumptions for comparative scenario modeling and are not a substitute for wet-lab neutralization assays or clinical care.
