export interface BackendHealth {
  status: string;
  app_name: string;
  version: string;
  temporal_cutoff_date: string;
  esm2_model: string;
  gpu_available: boolean;
  db_backend: string;
  artifacts_ready: boolean;
}

export interface BackendSequenceRecord {
  record_id: string;
  pathogen_match: string;
  classification: 'threat' | 'neutral_decoy' | 'non_viable' | 'unmatched';
  risk_category: string;
  aggregate_escape_risk: number;
  viability_score: number;
  receptor_affinity_multiplier: number;
  furin_cleavage_multiplier: number;
  neutralization_escape_factor: number;
  mutations: Array<{
    mutation: string;
    site: number;
    wt_aa: string;
    mut_aa: string;
    escape_score?: number;
    viability_score?: number;
  }>;
  rationale?: string[];
}

export interface BackendFastaJobResponse {
  job_id: string;
  filename: string;
  summary: {
    total_records: number;
    threats: number;
    neutral_decoys: number;
    non_viable: number;
    unmatched: number;
    /** Measured server time for this run, against the 10 s live-stage gate. */
    processing_ms?: number;
    records_per_second?: number;
    stage_gate_seconds?: number;
    within_stage_gate?: boolean;
  };
  sequences: BackendSequenceRecord[];
  live_organ_simulation?: BackendSimulationResponse;
  conserved_vulnerabilities?: Array<Record<string, unknown>>;
}

export interface BackendOrganMetric {
  organ: string;
  peak_load: number;
  time_to_peak_hours: number;
  auc: number;
}

export interface BackendSimulationResponse {
  simulation_id?: string;
  /** Measured solve time, against the 200 ms live-response budget. */
  solver_ms?: number;
  solver_budget_ms?: number;
  simulation: {
    dominant_organ: string;
    total_systemic_auc: number;
    time_hours: number[];
    immune_pressure: number[];
    organs: Record<
      string,
      {
        pathogen_load: number[];
        infected_cell_fraction: number[];
        susceptible_cell_fraction: number[];
      }
    >;
    organ_metrics: Record<string, BackendOrganMetric>;
    wildtype_comparison?: {
      organ_metrics: Record<string, BackendOrganMetric>;
    };
  };
}

export interface BackendRandomBaseline {
  auroc_mean: number;
  auroc_std: number;
  auprc_baseline: number;
  recall_at_top_10pct?: number;
  recall_at_top_15pct?: number;
  recall_at_top_20pct?: number;
  recall_at_top_25pct?: number;
  [key: string]: unknown;
}

/** One holdout's scores, alongside the random baseline it is judged against. */
export interface BackendBenchmark {
  n_samples?: number;
  n_positives?: number;
  n_negatives?: number;
  auroc?: number;
  auprc?: number;
  recall_at_0_5?: number;
  recall_at_top_10pct?: number;
  recall_at_top_15pct?: number;
  recall_at_top_20pct?: number;
  recall_at_top_25pct?: number;
  random_baseline?: BackendRandomBaseline;
  auroc_gain_over_random?: number;
  recall_gain_over_random?: number;
  [key: string]: unknown;
}

export interface BackendEvaluationMetrics {
  temporal_cutoff_date: string;
  esm2_model?: string;
  feature_count?: number;
  benchmarks?: Record<string, BackendBenchmark>;
  models?: Array<Record<string, unknown>>;
  leakage_audits?: Record<string, unknown>;
  biontech_voc_neutralization_evidence?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';
const TOKEN_KEY = 'pathoscope_jwt';

async function requestRaw(path: string, init?: RequestInit, timeoutMs = 15000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    // Attach the signed-in researcher's token to every call, so analyses and
    // simulation runs are attributed to them in the audit trail.
    const token = localStorage.getItem(TOKEN_KEY);
    const headers = new Headers(init?.headers);
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text();
      try {
        const parsed = JSON.parse(text) as { detail?: string };
        if (parsed.detail) throw new Error(parsed.detail);
      } catch (e) {
        if (e instanceof Error && !(e instanceof SyntaxError)) throw e;
      }
      throw new Error(text || `HTTP ${res.status}`);
    }
    return res;
  } finally {
    window.clearTimeout(timer);
  }
}

async function requestJson<T>(path: string, init?: RequestInit, timeoutMs = 15000): Promise<T> {
  const res = await requestRaw(path, init, timeoutMs);
  return (await res.json()) as T;
}

async function requestText(path: string, init?: RequestInit, timeoutMs = 25000): Promise<string> {
  const res = await requestRaw(path, init, timeoutMs);
  return res.text();
}

export async function fetchBackendHealth(): Promise<BackendHealth> {
  return requestJson<BackendHealth>('/health', undefined, 3000);
}

export async function postAnalyzeFastaText(payload: {
  filename: string;
  fasta_content: string;
  neutralization_rate?: number;
  horizon_hours?: number;
}): Promise<BackendFastaJobResponse> {
  return requestJson<BackendFastaJobResponse>('/sequences/analyze-text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, 45000);
}

export async function postAnalyzeFastaFile(
  file: File,
  neutralizationRate = 0.35,
  horizonHours = 240,
): Promise<BackendFastaJobResponse> {
  const form = new FormData();
  form.append('file', file);
  form.append('neutralization_rate', String(neutralizationRate));
  form.append('horizon_hours', String(horizonHours));
  return requestJson<BackendFastaJobResponse>('/sequences/analyze', {
    method: 'POST',
    body: form,
  }, 45000);
}

export async function postAnalyzeSampleBlindFasta(neutralizationRate = 0.35): Promise<BackendFastaJobResponse> {
  return requestJson<BackendFastaJobResponse>(
    `/sequences/analyze-sample?neutralization_rate=${encodeURIComponent(neutralizationRate)}`,
    { method: 'POST' },
    45000,
  );
}

export async function fetchBackendOrganTropism(
  pathogenProfile = 'sars_cov_2_spike',
  receptorAffinity = 1.0,
): Promise<BackendTropismResponse> {
  return requestJson<BackendTropismResponse>(
    `/tropism/organs?pathogen_profile=${encodeURIComponent(pathogenProfile)}&receptor_affinity=${receptorAffinity}`,
    undefined,
    25000,
  );
}

export async function postRunBackendSimulation(params: {
  pathogen_profile?: string;
  receptor_affinity: number;
  neutralization_rate: number;
  antibody_escape: number;
  viability_factor: number;
  systemic_transfer_scale: number;
  horizon_hours?: number;
}): Promise<BackendSimulationResponse> {
  return requestJson<BackendSimulationResponse>('/simulation/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pathogen_profile: params.pathogen_profile ?? 'sars_cov_2_spike',
      receptor_affinity: params.receptor_affinity,
      furin_cleavage_factor: 1.0,
      neutralization_rate: params.neutralization_rate,
      antibody_escape: params.antibody_escape,
      viability_factor: params.viability_factor,
      systemic_transfer_scale: params.systemic_transfer_scale,
      horizon_hours: params.horizon_hours ?? 240,
      include_wildtype_comparison: true,
    }),
  });
}

/** One Omicron mutation, ranked among mutations the frozen model never saw. */
export interface TimeMachineMutation {
  mutation: string;
  site: number;
  score: number;
  rank: number;
  percentile: number;
  /** Rank divided by the unseen-set size: 0.001 means the top 0.1%. */
  top_fraction: number;
  /** Times this mutation was already recorded before the cutoff. */
  pre_cutoff_count: number;
}

export interface TimeMachineReplay {
  cutoff_date: string;
  model: string;
  timeline: { variant: string; first_reported_to_who: string; designated_voc: string; source: string };
  frozen: { train_count: number; declared_boundary_month: string; train_keys_sha256?: string };
  unseen: { holdout_count: number; positives: number; negatives: number; declared_boundary_month: string; holdout_keys_sha256?: string };
  leakage: {
    passed: boolean;
    overlap_count: number;
    checks: Array<{ check: string; passed: boolean; detail?: string }>;
  };
  omicron_mutations: TimeMachineMutation[];
  summary: {
    omicron_count: number;
    within_top_10pct: number;
    within_top_15pct: number;
    within_top_20pct: number;
    expected_by_chance_top_10pct: number;
    expected_by_chance_top_20pct: number;
    median_percentile: number;
    seen_before_cutoff: number;
  };
}

export async function fetchTimeMachineReplay(): Promise<TimeMachineReplay> {
  return requestJson<TimeMachineReplay>('/evaluation/time-machine');
}

export async function fetchBackendEvaluationMetrics(): Promise<BackendEvaluationMetrics> {
  return requestJson<BackendEvaluationMetrics>('/evaluation/metrics');
}

export async function fetchBackendLeakageAudit(): Promise<Record<string, unknown>> {
  return requestJson<Record<string, unknown>>('/evaluation/leakage-audit');
}

// ---------------------------------------------------------------------------
// Organ tropism
// ---------------------------------------------------------------------------

export interface BackendReceptorContribution {
  gene_symbol: string;
  weight: number;
  normalized_expression: number;
  effective_contribution: number;
  hpa_consensus_mean_ntpm?: number | null;
  gtex_mean_ntpm?: number | null;
  hpa_ihc_max_score?: number | null;
}

export interface BackendOrganTropism {
  organ: string;
  label: string;
  position_xyz: [number, number, number];
  primary_role: string;
  raw_receptor_score: number;
  physiological_barrier_factor: number;
  /** The modelled share of entry this organ takes, 0..1. */
  tropism_entry_index: number;
  relative_tropism_share_pct?: number;
  dominant_receptors: string[];
  receptor_breakdown: BackendReceptorContribution[];
}

export interface BackendTropismResponse {
  pathogen_profile: string;
  receptor_affinity_multiplier: number;
  furin_cleavage_multiplier: number;
  receptor_weights: Record<string, number>;
  organs: BackendOrganTropism[];
}

// ---------------------------------------------------------------------------
// Conserved vulnerability targets
// ---------------------------------------------------------------------------

export interface BackendTargetRegion {
  start_site: number;
  end_site: number;
  domain: string;
  motif_sequence: string;
  vulnerability_score: number;
  adjusted_score: number;
  conservation_score: number;
  mean_predicted_escape: number;
  mutation_constraint_score: number;
  pre_cutoff_gisaid_mutations: number;
  post_cutoff_omicron_hits: number;
  user_mutated_positions: number[];
  is_intact_in_uploaded_isolate: boolean;
  mechanism_rationale: string;
}

export interface BackendVulnerabilityResponse {
  target_regions: BackendTargetRegion[];
  orthogonal_combinations?: Array<Record<string, unknown>>;
  retrospective_validation?: Record<string, unknown>;
}

export async function fetchBackendConservedTargets(topN = 8): Promise<BackendVulnerabilityResponse> {
  return requestJson<BackendVulnerabilityResponse>(`/vulnerability/targets?top_n=${topN}`, undefined, 30000);
}

export function getBackendEvalReportDownloadUrl(): string {
  return `${API_BASE}/evaluation/report.pdf?download=true`;
}

/** Inline (viewable) URL for the typeset evaluation report. */
export function getBackendEvalReportUrl(): string {
  return `${API_BASE}/evaluation/report.pdf`;
}

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------


/**
 * Hold the signed-in researcher's access token.
 *
 * Kept in localStorage so a refresh does not drop the session, and read back
 * on every request below, which is why signing out must clear it.
 */
export function setStoredToken(token: string): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export interface AuthMeResponse {
  user_id: string;
  email: string | null;
  role: string;
  full_name: string | null;
  organization?: string | null;
  profile?: Record<string, unknown> | null;
}

/** Ask the backend who it believes the bearer token belongs to. */
export async function fetchAuthMe(): Promise<AuthMeResponse> {
  return requestJson<AuthMeResponse>('/auth/me');
}

// ---------------------------------------------------------------------------
// PubChem Compound Reference & 3D Conformers
// ---------------------------------------------------------------------------

export interface BackendCompoundRecord {
  compound_id: number;
  name: string;
  iupac_name: string | null;
  molecular_formula: string | null;
  molecular_weight: number | null;
  smiles: string | null;
  connectivity_smiles: string | null;
  inchi_key: string | null;
  xlogp: number | null;
  tpsa: number | null;
  charge: number | null;
  hbond_donors: number | null;
  hbond_acceptors: number | null;
  rotatable_bonds: number | null;
  heavy_atoms: number | null;
  synonyms: string[];
  conformer_sdf?: string | null;
  conformer_available: boolean;
  conformer_note: string | null;
  source: string;
}

export interface BackendCompoundSearchMatch {
  compound_id: number;
  molecular_formula: string | null;
  molecular_weight: number | null;
  inchi_key: string | null;
}

export async function resolveBackendCompound(
  query: string,
  includeConformer = true,
): Promise<BackendCompoundRecord> {
  return requestJson<BackendCompoundRecord>(
    `/compounds/resolve?query=${encodeURIComponent(query)}&include_conformer=${includeConformer}`,
    undefined,
    25000,
  );
}

export async function searchBackendCompounds(
  query: string,
  limit = 8,
): Promise<{ count: number; matches: BackendCompoundSearchMatch[] }> {
  return requestJson<{ count: number; matches: BackendCompoundSearchMatch[] }>(
    `/compounds/search?query=${encodeURIComponent(query)}&limit=${limit}`,
    undefined,
    20000,
  );
}

export async function fetchBackendCompoundConformer(compoundId: number): Promise<string> {
  return requestText(`/compounds/${compoundId}/conformer`, undefined, 25000);
}

// ---------------------------------------------------------------------------
// 3Dmol Protein Targets & BioNeMo NIM
// ---------------------------------------------------------------------------

export interface BackendThreeDmolResidue {
  site: number;
  wt: string;
  domain: string;
  chain: string;
  escape_score: number;
  conservation_score: number;
  vulnerability_score: number;
  is_ace2_contact: boolean;
  ab_footprint_count: number;
  is_user_mutated: boolean;
  user_mutation: string | null;
  color_escape: string;
  color_vulnerability: string;
}

export interface BackendThreeDmolHeatmap {
  pdb_id: string;
  pdb_url: string;
  target_chain: string;
  residue_count: number;
  user_mutated_sites: number[];
  legend: {
    escape_scale: Record<string, string>;
    vulnerability_scale: Record<string, string>;
  };
  residues: BackendThreeDmolResidue[];
}

export interface BackendBioNeMoStatus {
  docking_enabled: boolean;
  genmol_enabled: boolean;
  [key: string]: unknown;
}

export interface BackendDiffDockPose {
  rank: number;
  pose_index: number;
  confidence: number | null;
  ligand_sdf: string;
}

export interface BackendDiffDockResponse {
  target: {
    pdb_id: string;
    chain: string;
    site_start: number | null;
    site_end: number | null;
    atom_lines_sent: number;
  };
  ligand: { label: string; file_type: string };
  model: string;
  status: string;
  details: string;
  pose_count: number;
  best_confidence: number | null;
  poses: BackendDiffDockPose[];
}

export interface BackendGenMolResponse {
  model: string;
  status: string;
  scoring: string;
  molecule_count: number;
  molecules: { smiles: string; score: number | null }[];
}

export async function fetchBackend3DmolHeatmap(
  pdbId: '6M0J' | '6VXX' = '6M0J',
  jobId?: string | null,
): Promise<BackendThreeDmolHeatmap> {
  const qs = new URLSearchParams({ pdb_id: pdbId });
  if (jobId) qs.set('job_id', jobId);
  return requestJson<BackendThreeDmolHeatmap>(`/visualization/3dmol?${qs.toString()}`, undefined, 25000);
}

export async function fetchBackendPdbText(pdbId: '6M0J' | '6VXX' = '6M0J'): Promise<string> {
  return requestText(`/visualization/pdb/${pdbId}`, undefined, 30000);
}

export async function fetchBackendBioNeMoStatus(): Promise<BackendBioNeMoStatus> {
  return requestJson<BackendBioNeMoStatus>('/bionemo/status', undefined, 10000);
}

export async function postRunBackendDiffDock(payload: {
  pdb_id: '6M0J' | '6VXX';
  site_start?: number;
  site_end?: number;
  ligand?: string;
  ligand_preset?: 'nirmatrelvir' | 'camostat' | 'aspirin_control';
  ligand_file_type?: 'txt' | 'sdf' | 'mol2';
  num_poses?: number;
}): Promise<BackendDiffDockResponse> {
  return requestJson<BackendDiffDockResponse>(
    '/bionemo/diffdock',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    60000,
  );
}

export async function postRunBackendGenMol(payload: {
  smiles: string;
  num_molecules?: number;
  scoring?: 'QED' | 'LogP';
}): Promise<BackendGenMolResponse> {
  return requestJson<BackendGenMolResponse>(
    '/bionemo/genmol',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    45000,
  );
}

// ---------------------------------------------------------------------------
// Data Provenance & External References
// ---------------------------------------------------------------------------

export interface BackendDataSource {
  category: string;
  name: string;
  detail: string;
  url: string;
  licence: string;
}

export async function fetchBackendDataSources(): Promise<{ count: number; sources: BackendDataSource[] }> {
  return requestJson<{ count: number; sources: BackendDataSource[] }>('/evaluation/data-sources');
}

// ---------------------------------------------------------------------------
// Persistence: analysis history, audit trail, dataset provenance
// ---------------------------------------------------------------------------

export interface BackendAnalysisJob {
  id: string;
  user_id: string | null;
  filename: string;
  storage_path: string | null;
  fasta_sha256: string | null;
  record_count: number;
  threat_count: number;
  decoy_count: number;
  non_viable_count: number;
  status: string;
  created_at: string;
}

/** Previously analysed FASTA submissions, newest first. */
export async function fetchBackendAnalysisJobs(limit = 15): Promise<{ jobs: BackendAnalysisJob[] }> {
  return requestJson<{ jobs: BackendAnalysisJob[] }>(`/sequences/jobs?limit=${limit}`);
}

export interface BackendAuditLog {
  id: string;
  event_type: string;
  actor: string;
  detail: Record<string, unknown> | null;
  created_at: string;
}

/** Provenance and analysis events, as recorded by the backend. */
export async function fetchBackendAuditLogs(limit = 25): Promise<{ logs: BackendAuditLog[] }> {
  return requestJson<{ logs: BackendAuditLog[] }>(`/audit/logs?limit=${limit}`);
}

export interface BackendDataset {
  id: string;
  name: string;
  source_url: string;
  version: string | null;
  temporal_cutoff_date: string | null;
  sha256: string | null;
  row_count: number | null;
  metadata?: Record<string, unknown> | null;
  created_at: string;
}

/** The curated datasets the models were built from. */
export async function fetchBackendDatasets(): Promise<{ count: number; datasets: BackendDataset[] }> {
  return requestJson<{ count: number; datasets: BackendDataset[] }>('/datasets');
}

// ---------------------------------------------------------------------------
// What-if: run several parameter sets through the ODE in one call
// ---------------------------------------------------------------------------

export interface BackendOrganMetric {
  peak_load: number;
  time_to_peak_hours: number;
  auc_load: number;
  final_load: number;
  [key: string]: unknown;
}

export interface BackendWhatIfScenario {
  name: string;
  parameters: Record<string, unknown>;
  simulation: {
    organ_metrics: Record<string, BackendOrganMetric>;
    total_systemic_auc: number;
    dominant_organ: string;
    [key: string]: unknown;
  };
}

export interface BackendWhatIfParams {
  pathogen_profile?: string;
  receptor_affinity: number;
  antibody_escape: number;
  neutralization_rate: number;
  viability_factor: number;
  systemic_transfer_scale: number;
  horizon_hours?: number;
}

/** Solve several scenarios server-side so they share one integrator and grid. */
export async function fetchBackendWhatIf(
  scenarios: Array<{ name: string; params: BackendWhatIfParams }>,
): Promise<{ scenario_count: number; scenarios: BackendWhatIfScenario[] }> {
  return requestJson<{ scenario_count: number; scenarios: BackendWhatIfScenario[] }>(
    '/simulation/what-if',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scenarios: scenarios.map((s) => ({
          name: s.name,
          params: {
            pathogen_profile: s.params.pathogen_profile ?? 'sars_cov_2_spike',
            receptor_affinity: s.params.receptor_affinity,
            furin_cleavage_factor: 1.0,
            antibody_escape: s.params.antibody_escape,
            neutralization_rate: s.params.neutralization_rate,
            viability_factor: s.params.viability_factor,
            systemic_transfer_scale: s.params.systemic_transfer_scale,
            horizon_hours: s.params.horizon_hours ?? 240,
          },
        })),
      }),
    },
    60000,
  );
}

// ---------------------------------------------------------------------------
// New pathogen identification and similarity-based organ prediction
// ---------------------------------------------------------------------------

/** What a researcher can tell us about a pathogen they have just encountered. */
export interface NewPathogenInput {
  name?: string;
  family?: string;
  genome_type?: string;
  envelope?: string;
  genome_length_kb?: number;
  primary_receptor?: string;
  replication_site?: string;
  entry_route?: string;
  transmission_mode?: string;
  host_reservoir?: string;
  r0?: number;
  incubation_days?: number;
  case_fatality_pct?: number;
}

export interface TraitComparison {
  trait: string;
  observed: string | number;
  reference: string | number | null;
  agreement: number;
}

export interface PathogenMatch {
  id: string;
  name: string;
  family: string | null;
  similarity: number;
  trait_coverage: number;
  confidence: number;
  matching_traits: TraitComparison[];
  differing_traits: TraitComparison[];
  source: string | null;
}

export interface PredictedOrgan {
  organ: string;
  label: string;
  predicted_tropism: number;
  agreement_across_matches: number;
  severity: string;
  simulatable: boolean;
  damage_mechanisms: Array<{ pathogen: string; mechanism: string }>;
}

export interface PathogenIdentifyResponse {
  identification_id?: string;
  status: 'ok' | 'no_confident_match' | 'insufficient_input';
  message: string;
  query_name: string | null;
  traits_supplied: string[];
  trait_coverage: number;
  matches: PathogenMatch[];
  organ_prediction: PredictedOrgan[];
  prediction_basis?: Array<{ id: string; name: string; confidence: number }>;
  disclaimer: string;
}

export interface PathogenHistoryEntry {
  id: string;
  actor: string;
  query_name: string | null;
  status: 'ok' | 'no_confident_match' | 'insufficient_input' | string | null;
  top_match: string | null;
  top_confidence: number | null;
  trait_coverage: number | null;
  traits_supplied: string[];
  input: NewPathogenInput | null;
  result: PathogenIdentifyResponse | null;
  created_at: string;
}

export interface PathogenReferenceResponse {
  count: number;
  pathogens: Array<Record<string, unknown>>;
  trait_vocabulary: Record<string, string[]>;
  trait_weights: Record<string, number>;
  organ_vocabulary: Record<string, string>;
  simulatable_organs: string[];
  provenance: string;
}

/** The documented catalogue, plus the vocabularies the input form is built from. */
export async function fetchPathogenReference(): Promise<PathogenReferenceResponse> {
  return requestJson<PathogenReferenceResponse>('/pathogens/reference', undefined, 25000);
}

/** Persisted pathogen identification runs (newest first). */
export async function fetchPathogenHistory(
  limit = 20,
): Promise<{ count: number; runs: PathogenHistoryEntry[] }> {
  return requestJson<{ count: number; runs: PathogenHistoryEntry[] }>(
    `/pathogens/history?limit=${limit}`,
    undefined,
    25000,
  );
}

/** Match a described pathogen and predict the organs it may target. */
export async function identifyNewPathogen(
  input: NewPathogenInput,
  topN = 5,
): Promise<PathogenIdentifyResponse> {
  return requestJson<PathogenIdentifyResponse>(
    '/pathogens/identify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, top_n: topN }),
    },
    40000,
  );
}

/* ---------------------------------------------------------------- *
 * Scenario comparison: one pathogen across host and environmental
 * conditions. The condition multipliers are modelling assumptions,
 * which is why every response carries a disclaimer the UI must show.
 * ---------------------------------------------------------------- */

export type SimCondition = {
  id: string;
  label: string;
  category: string;
  summary: string;
  rationale: string;
  source: string;
  param_multipliers: Record<string, number>;
  organ_entry_multipliers: Record<string, number>;
  is_baseline: boolean;
};

export type SimConditionCategory = {
  category: string;
  label: string;
  help: string;
  baseline_id: string | null;
  conditions: SimCondition[];
};

export type SimPathogenProfile = {
  profile: string;
  catalog_id: string | null;
  receptors: string[];
  receptor_weights: Record<string, number>;
  reason?: string;
};

export type SimConditionsResponse = {
  categories: SimConditionCategory[];
  pathogens: { simulatable: SimPathogenProfile[]; excluded: SimPathogenProfile[] };
  disclaimer: string;
};

export type ScenarioOrganMetric = {
  peak_load: number;
  time_to_peak_hours: number;
  auc_load: number;
  final_load: number;
  max_infected_pct: number;
  tropism_entry_index: number;
  organ_burden_share_pct: number;
};

export type ScenarioResult = {
  label: string;
  is_baseline: boolean;
  condition_ids: string[];
  condition_labels: string[];
  applied_param_factors: Record<string, number>;
  applied_organ_entry_factors: Record<string, number>;
  effective_parameters: Record<string, number>;
  entry_index_by_organ: Record<string, number>;
  organ_metrics: Record<string, ScenarioOrganMetric>;
  total_systemic_auc: number;
  dominant_organ: string;
  time_hours: number[];
  immune_pressure: number[];
  organ_load_curves: Record<string, number[]>;
  vs_baseline?: {
    total_auc_ratio: number;
    total_auc_delta_pct: number;
    verdict: string;
    organs: Record<string, { auc_ratio: number; peak_delta_pct: number }>;
  };
};

export type ScenarioCompareResponse = {
  status: string;
  message?: string;
  simulatable?: string[];
  pathogen_profile: string;
  catalog_id: string | null;
  horizon_hours: number;
  organs: string[];
  baseline_condition_ids: string[];
  scenarios: ScenarioResult[];
  tropism_shift: { label: string; dominant_organ: string; baseline_dominant_organ: string }[];
  warnings: string[];
  disclaimer: string;
};

export function fetchSimulationConditions(): Promise<SimConditionsResponse> {
  return requestJson<SimConditionsResponse>('/simulation/conditions', undefined, 20000);
}

export function compareScenarios(body: {
  pathogen_profile: string;
  scenarios: { label?: string; condition_ids: string[] }[];
  horizon_hours?: number;
}): Promise<ScenarioCompareResponse> {
  return requestJson<ScenarioCompareResponse>(
    '/simulation/compare',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    60000,
  );
}

export interface AssistantTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantStatusResponse {
  enabled: boolean;
  models: string[];
  languages: Array<{ code: string; label: string }>;
}

export interface AssistantAskResponse {
  answer: string;
  model: string;
  language: string;
}

export async function fetchAssistantStatus(): Promise<AssistantStatusResponse> {
  return requestJson<AssistantStatusResponse>('/assistant/status', undefined, 5000);
}

export async function askOpasAssistant(payload: {
  question: string;
  language: string;
  context: Record<string, unknown>;
  history: AssistantTurn[];
}): Promise<AssistantAskResponse> {
  return requestJson<AssistantAskResponse>(
    '/assistant/ask',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    45000,
  );
}

/* ---------------------------------------------------------------- *
 * Researcher chat. Messages are persisted by the backend and also
 * broadcast over Ably, so the page loads history over REST and then
 * listens for anything that arrives after it.
 * ---------------------------------------------------------------- */

export type ChatStatus = {
  enabled: boolean;
  channel_prefix: string;
  key_id: string | null;
  token_ttl_seconds: number;
  auth_required: boolean;
};

export type ChatRoom = {
  id: string;
  name: string;
  topic: string;
  description: string;
  created_by: string;
  created_at: string;
  message_count: number;
  last_message_at: string | null;
  last_sender_name: string | null;
  last_message_preview: string | null;
  ably_channel: string;
};

export type ChatAttachment = {
  kind: 'fasta_job' | 'simulation_run' | 'pdb_target' | 'mutation';
  ref_id: string;
  title: string;
  subtitle?: string | null;
  metrics?: Record<string, unknown>;
  route?: string | null;
};

export type ChatMessage = {
  id: string;
  room_id: string;
  content: string;
  message_type: 'text' | 'finding' | 'system';
  sender_id: string;
  sender_name: string;
  sender_role?: string | null;
  sender_org?: string | null;
  reply_to_id?: string | null;
  attachment?: ChatAttachment | null;
  reactions?: Record<string, string[]>;
  created_at: string;
};

export function fetchChatStatus(): Promise<ChatStatus> {
  return requestJson<ChatStatus>('/chat/status', undefined, 15000);
}

export function fetchChatRooms(): Promise<{ rooms: ChatRoom[]; ably_enabled: boolean }> {
  return requestJson<{ rooms: ChatRoom[]; ably_enabled: boolean }>('/chat/rooms', undefined, 20000);
}

export function createChatRoom(body: {
  name: string;
  topic?: string;
  description?: string;
}): Promise<ChatRoom> {
  return requestJson<ChatRoom>(
    '/chat/rooms',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    20000,
  );
}

export function fetchChatMessages(
  roomId: string,
  limit = 80,
): Promise<{ room: ChatRoom; count: number; messages: ChatMessage[] }> {
  return requestJson<{ room: ChatRoom; count: number; messages: ChatMessage[] }>(
    `/chat/rooms/${encodeURIComponent(roomId)}/messages?limit=${limit}`,
    undefined,
    25000,
  );
}

export function postChatMessage(
  roomId: string,
  body: {
    content: string;
    message_type?: 'text' | 'finding' | 'system';
    sender_name?: string;
    sender_role?: string;
    attachment?: ChatAttachment;
  },
): Promise<{ message: ChatMessage; realtime_published: boolean }> {
  return requestJson<{ message: ChatMessage; realtime_published: boolean }>(
    `/chat/rooms/${encodeURIComponent(roomId)}/messages`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    25000,
  );
}

export function toggleChatReaction(
  roomId: string,
  messageId: string,
  reaction: 'verify' | 'flag' | 'insight' | 'ack',
): Promise<{ message: ChatMessage; realtime_published: boolean }> {
  return requestJson<{ message: ChatMessage; realtime_published: boolean }>(
    `/chat/rooms/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(messageId)}/reactions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reaction }),
    },
    20000,
  );
}

/** Mint a scoped Ably token. The API key itself never reaches the browser. */
export function mintChatToken(clientId?: string): Promise<Record<string, unknown>> {
  return requestJson<Record<string, unknown>>(
    '/chat/token',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(clientId ? { client_id: clientId } : {}),
    },
    20000,
  );
}

/** Saved ODE runs, so the Simulation Lab can show what was run before. */
export type SavedSimulationRun = {
  id: string;
  job_id: string | null;
  pathogen_profile: string;
  parameters: Record<string, number | string>;
  dominant_organ: string;
  total_systemic_auc: number;
  organ_metrics: Record<string, { auc_load: number; peak_load: number; final_load: number }>;
  created_at?: string;
};

export function fetchSimulationRuns(limit = 10): Promise<{ count: number; runs: SavedSimulationRun[] }> {
  return requestJson<{ count: number; runs: SavedSimulationRun[] }>(
    `/simulation/runs?limit=${limit}`,
    undefined,
    20000,
  );
}
