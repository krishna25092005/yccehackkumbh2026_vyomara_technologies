# PATHOSCOPE Backend API Guide (For Frontend Integration)

Base URL (local dev): `http://localhost:8000/api/v1`  
Interactive Swagger UI: `http://localhost:8000/docs`

## Key Endpoints

### 1. System Health
- `GET /health` -> Returns GPU/ESM2 readiness, `temporal_cutoff_date`, `db_backend` (`"sqlite"` or `"supabase"`), and artifact readiness.

### 2. Sequence Lab & Blind FASTA Stage Test
- `POST /sequences/analyze` (`multipart/form-data`: `file`, optional `neutralization_rate`, `horizon_hours`)
- `POST /sequences/analyze-text` (`application/json`: `{ filename, fasta_content, neutralization_rate, horizon_hours }`)
- `POST /sequences/analyze-sample` (One-click stage test on `sample_blind_test.fasta`)
- `GET /sequences/jobs` & `GET /sequences/jobs/{job_id}`

**Response contains:**
- `summary`: `{ total_records, threats, neutral_decoys, non_viable, unmatched }`
- `sequences[]`: Ranked list of parsed isolates with `classification` (`"threat" | "neutral_decoy" | "non_viable"`), `risk_category`, `aggregate_escape_risk`, `viability_score`, `receptor_affinity_multiplier`, `furin_cleavage_multiplier`, `mutations[]`, `bacterial_amr` (when bacterial), and `rationale[]`.
- `live_organ_simulation`: Coupled 5-organ ODE curves automatically driven by the highest-risk viable isolate!
- `conserved_vulnerabilities`: Durable target epitopes intact in the uploaded isolate.
- `protein_3dmol_heatmap`: Residue-level colors (`color_escape`, `color_vulnerability`) & `user_mutated_sites` for `3Dmol.js`.

### 3. Organ Explorer (3D Human Digital Twin)
- `GET /tropism/organs?pathogen_profile=sars_cov_2_spike&receptor_affinity=1.0&furin_cleavage_factor=1.0`
  - Returns `nasal`, `lung`, `gut`, `cns`, `liver` with `position_xyz`, `tropism_entry_index`, `relative_tropism_share_pct`, `dominant_receptors`, and full HPA/GTEx/IHC `receptor_breakdown`.
- `GET /tropism/receptors` -> Full 95-row Human Protein Atlas + GTEx expression table.

### 4. Simulation Lab (Live ODE Sliders & What-If)
- `POST /simulation/run` -> Accepts `{ pathogen_profile, receptor_affinity, furin_cleavage_factor, neutralization_rate, antibody_escape, viability_factor, horizon_hours, include_wildtype_comparison }`.
  - Returns `time_hours`, `immune_pressure`, `organs.{nasal|lung|gut|cns|liver}.{pathogen_load, infected_cell_fraction, susceptible_cell_fraction}`, `organ_metrics`, and `timeline_snapshots` (pre-sampled timestamps for 3D human body timeline slider).
- `POST /simulation/what-if` -> Compare up to 6 named scenarios side by side.

### 5. Conserved Vulnerability & 3Dmol.js Protein Heatmap
- `GET /vulnerability/targets?top_n=8&window_size=15&mutated_sites=417,484,501`
- `GET /visualization/3dmol?pdb_id=6M0J&job_id=...` (supports `6M0J` RBD-ACE2 and `6VXX` full Spike)
- `GET /visualization/pdb/{pdb_id}` -> Direct `.pdb` text response for `3Dmol.js` `addModel()`.

### 6. Evaluation Center & Zero-Leakage Audit
- `GET /evaluation/metrics` -> Temporal-holdout AUROC/Recall vs Random Baseline + BioNTech VOC neutralization table.
- `GET /evaluation/leakage-audit` -> Cryptographic SHA-256 split hashes & zero-overlap checks.
- `GET /evaluation/report` (`?download=true`) -> `EVAL_REPORT.md`.
- `GET /audit/logs` -> Data provenance & run history.
