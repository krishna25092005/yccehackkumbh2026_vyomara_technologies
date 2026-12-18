# PATHOSCOPE Backend API Guide (For Frontend Integration)

Base URL (local dev): `http://localhost:8000/api/v1`  
Interactive Swagger UI: `http://localhost:8000/docs`

## Key Endpoints

### 1. System Health & Auth
- `GET /health` -> Returns GPU/ESM2 readiness, `temporal_cutoff_date`, `db_backend` (`"sqlite"` or `"supabase"`), `bionemo_docking_enabled`, `bionemo_genmol_enabled`, and artifact readiness.
- `GET /auth/me` -> Verifies Supabase Bearer JWT via JWKS (`ES256`/`RS256`) and returns researcher profile (`401` if unauthenticated). Pass `Authorization: Bearer <jwt>` on `/sequences/analyze*` or `/sequences/jobs?mine_only=true` for user-scoped persistence; set `AUTH_REQUIRED=true` to require auth on protected endpoints.

### 2. Sequence Lab & Blind FASTA Stage Test
- `POST /sequences/analyze` (`multipart/form-data`: `file`, optional `neutralization_rate`, `horizon_hours`)
- `POST /sequences/analyze-text` (`application/json`: `{ filename, fasta_content, neutralization_rate, horizon_hours }`)
- `POST /sequences/analyze-sample` (One-click stage test on `sample_blind_test.fasta`)
- `GET /sequences/jobs` (`?limit=20&mine_only=false`) & `GET /sequences/jobs/{job_id}` & `GET /sequences/jobs/{job_id}/sequences`

**Supported FASTA Pathogens:** `sars_cov_2_spike`, `bacterial_amr` (NCBI NDARO), `influenza` (H1N1 HA), `nipah` (G glycoprotein), and `lassa` (GPC).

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
  - Returns `simulation_id`, `time_hours`, `immune_pressure`, `organs.{nasal|lung|gut|cns|liver}.{pathogen_load, infected_cell_fraction, susceptible_cell_fraction}`, `organ_metrics`, and `timeline_snapshots` (pre-sampled timestamps for 3D human body timeline slider).
- `GET /simulation/runs` (`?limit=20&job_id=...`) & `GET /simulation/runs/{sim_id}` -> Retrieve persisted ODE simulation runs.
- `POST /simulation/what-if` -> Compare up to 6 named scenarios side by side.

### 5. Conserved Vulnerability & 3Dmol.js Protein Heatmap
- `GET /vulnerability/targets?top_n=8&window_size=15&mutated_sites=417,484,501`
- `GET /visualization/3dmol?pdb_id=6M0J&job_id=...` (supports `6M0J` RBD-ACE2 and `6VXX` full Spike)
- `GET /visualization/pdb/{pdb_id}` -> Direct `.pdb` text response for `3Dmol.js` `addModel()`.

### 6. Evaluation Center, Provenance & Audit
- `GET /evaluation/metrics` -> Temporal-holdout AUROC/Recall vs Random Baseline + BioNTech VOC neutralization table.
- `GET /evaluation/leakage-audit` -> Cryptographic SHA-256 split hashes & zero-overlap checks.
- `GET /evaluation/report` (`?download=true`) -> `EVAL_REPORT.md`.
- `GET /datasets` -> Curated dataset provenance & checksums synced to DB.
- `GET /evidence` (`?mutation=...&domain=...&source=...`) -> Curated DMS, VOC & NCBI NDARO mutation evidence rows.
- `GET /audit/logs` -> Data provenance & run history.

### 7. Optional NVIDIA BioNeMo NIM Enhancements
- `GET /bionemo/status` -> Readiness, presets (`nirmatrelvir`, `camostat`, `aspirin_control`), and supported PDB targets (`6M0J`, `6VXX`).
- `POST /bionemo/diffdock` -> Molecular docking of a small-molecule ligand (`ligand` or `ligand_preset`) against `6M0J`/`6VXX` via NVIDIA DiffDock NIM (returns confidence-ranked SDF poses for `3Dmol.js`).
- `POST /bionemo/genmol` -> SAFE/SMILES molecule generation via NVIDIA GenMol NIM (requires `ENABLE_BIONEMO_GENMOL=true`).

### 8. Researcher Group Chat (Ably Realtime + Dual Persistence)
- `GET /chat/status` -> Ably Realtime readiness, `channel_prefix`, and non-secret `key_id`.
- `POST /chat/token` -> Signs a scoped Ably `TokenRequest` (`clientId` + `pathoscope:researchers:*` capability) without exposing `ABLY_API_KEY`.
- `GET /chat/rooms` & `POST /chat/rooms` -> List or create multi-researcher channels (`general-surveillance`, `sequence-triage`, `ode-tropism-lab`, `targets-bionemo`, plus custom rooms).
- `GET /chat/rooms/{room_id}/messages` & `POST /chat/rooms/{room_id}/messages` -> Load chronological history or persist + broadcast a message (supports `finding` escalation, `reply_to_id`, and attached FASTA/ODE/PDB artifacts) over Ably.
- `POST /chat/rooms/{room_id}/messages/{message_id}/reactions` -> Toggle peer-review reactions (`verify`, `flag`, `insight`, `ack`) and broadcast updates over Ably.
