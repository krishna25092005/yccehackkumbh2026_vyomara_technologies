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

export interface BackendEvaluationMetrics {
  temporal_cutoff_date: string;
  models?: Array<Record<string, unknown>>;
  leakage_audits?: Record<string, unknown>;
  biontech_voc_neutralization_evidence?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';
const TOKEN_KEY = 'pathoscope_jwt';

async function requestJson<T>(path: string, init?: RequestInit, timeoutMs = 15000): Promise<T> {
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
      throw new Error(text || `HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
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
) {
  return requestJson<{
    organs: Array<{
      organ: string;
      tropism_entry_index: number;
      relative_tropism_share_pct?: number;
      dominant_receptors: string[];
      receptor_breakdown: Array<{ gene_symbol: string; normalized_expression: number; source: string }>;
    }>;
  }>(`/tropism/organs?pathogen_profile=${encodeURIComponent(pathogenProfile)}&receptor_affinity=${receptorAffinity}`);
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

export async function fetchBackendEvaluationMetrics(): Promise<BackendEvaluationMetrics> {
  return requestJson<BackendEvaluationMetrics>('/evaluation/metrics');
}

export async function fetchBackendLeakageAudit(): Promise<Record<string, unknown>> {
  return requestJson<Record<string, unknown>>('/evaluation/leakage-audit');
}

export async function fetchBackendConservedTargets(topN = 8): Promise<Record<string, unknown>> {
  return requestJson<Record<string, unknown>>(`/vulnerability/targets?top_n=${topN}`);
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
