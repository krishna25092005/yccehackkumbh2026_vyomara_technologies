import axios, { AxiosError } from 'axios';
import type {
  AblyStatusResponse,
  BioNeMoStatusResponse,
  ChatAttachment,
  ChatMessage,
  ChatReactionKey,
  ChatRoom,
  DiffDockResponse,
  EvaluationMetricsResponse,
  FastaJobResponse,
  FastaJobSummary,
  GenMolResponse,
  HealthResponse,
  PathogenProfile,
  SimulationPayload,
  SimulationRequestPayload,
  SimulationRunRecord,
  ThreeDmolHeatmapResponse,
  TropismMapResponse,
  VulnerabilityResponse,
} from './types';

const TOKEN_KEY = 'pathoscope_jwt';

export const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export const apiClient = axios.create({
  baseURL: API_BASE,
  timeout: 120_000,
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function getStoredToken(): string {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setStoredToken(token: string): void {
  const trimmed = token.trim();
  if (trimmed) {
    localStorage.setItem(TOKEN_KEY, trimmed);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof AxiosError) {
    const detail = err.response?.data?.detail;
    if (typeof detail === 'string' && detail) return detail;
    if (err.message) return err.message;
  }
  if (err instanceof Error) return err.message;
  return 'Unexpected API error';
}

export async function fetchHealth(): Promise<HealthResponse> {
  const { data } = await apiClient.get<HealthResponse>('/health');
  return data;
}

export async function analyzeSampleFasta(neutralizationRate = 0.35): Promise<FastaJobResponse> {
  const { data } = await apiClient.post<FastaJobResponse>('/sequences/analyze-sample', null, {
    params: { neutralization_rate: neutralizationRate },
  });
  return data;
}

export async function analyzeFastaFile(
  file: File,
  neutralizationRate = 0.35,
  horizonHours = 168,
): Promise<FastaJobResponse> {
  const form = new FormData();
  form.append('file', file);
  form.append('neutralization_rate', String(neutralizationRate));
  form.append('horizon_hours', String(horizonHours));
  const { data } = await apiClient.post<FastaJobResponse>('/sequences/analyze', form);
  return data;
}

export async function analyzeFastaText(payload: {
  filename: string;
  fasta_content: string;
  neutralization_rate?: number;
  horizon_hours?: number;
}): Promise<FastaJobResponse> {
  const { data } = await apiClient.post<FastaJobResponse>('/sequences/analyze-text', payload);
  return data;
}

export async function fetchSequenceJobs(limit = 20, mineOnly = false): Promise<FastaJobSummary[]> {
  const { data } = await apiClient.get<{ jobs: FastaJobSummary[] }>('/sequences/jobs', {
    params: { limit, mine_only: mineOnly },
  });
  return data.jobs;
}

export async function fetchSequenceJob(jobId: string): Promise<FastaJobResponse> {
  const { data } = await apiClient.get<FastaJobResponse>(`/sequences/jobs/${jobId}`);
  return data;
}

export async function fetchOrganTropism(
  pathogenProfile: PathogenProfile,
  receptorAffinity = 1.0,
  furinCleavageFactor = 1.0,
): Promise<TropismMapResponse> {
  const { data } = await apiClient.get<TropismMapResponse>('/tropism/organs', {
    params: {
      pathogen_profile: pathogenProfile,
      receptor_affinity: receptorAffinity,
      furin_cleavage_factor: furinCleavageFactor,
    },
  });
  return data;
}

export async function fetchReceptorTable(organ?: string, geneSymbol?: string) {
  const { data } = await apiClient.get<{ count: number; records: Record<string, unknown>[] }>('/tropism/receptors', {
    params: { organ: organ || undefined, gene_symbol: geneSymbol || undefined },
  });
  return data;
}

export async function runSimulation(payload: SimulationRequestPayload): Promise<SimulationPayload> {
  const { data } = await apiClient.post<SimulationPayload>('/simulation/run', payload);
  return data;
}

export async function runWhatIfScenarios(scenarios: { name: string; params: SimulationRequestPayload }[]) {
  const { data } = await apiClient.post<{
    scenario_count: number;
    scenarios: ({ name: string } & SimulationPayload)[];
  }>('/simulation/what-if', { scenarios });
  return data;
}

export async function fetchSimulationRuns(limit = 20, jobId?: string): Promise<SimulationRunRecord[]> {
  const { data } = await apiClient.get<{ count: number; runs: SimulationRunRecord[] }>('/simulation/runs', {
    params: { limit, job_id: jobId || undefined },
  });
  return data.runs;
}

export async function fetchVulnerabilityTargets(
  topN = 8,
  windowSize = 15,
  mutatedSites?: number[],
): Promise<VulnerabilityResponse> {
  const { data } = await apiClient.get<VulnerabilityResponse>('/vulnerability/targets', {
    params: {
      top_n: topN,
      window_size: windowSize,
      mutated_sites: mutatedSites?.length ? mutatedSites.join(',') : undefined,
    },
  });
  return data;
}

export async function fetch3DmolHeatmap(pdbId: '6M0J' | '6VXX', jobId?: string): Promise<ThreeDmolHeatmapResponse> {
  const { data } = await apiClient.get<ThreeDmolHeatmapResponse>('/visualization/3dmol', {
    params: { pdb_id: pdbId, job_id: jobId || undefined },
  });
  return data;
}

export async function fetchPdbText(pdbId: '6M0J' | '6VXX'): Promise<string> {
  const { data } = await apiClient.get<string>(`/visualization/pdb/${pdbId}`, {
    responseType: 'text',
  });
  return data;
}

export async function fetchEvaluationMetrics(): Promise<EvaluationMetricsResponse> {
  const { data } = await apiClient.get<EvaluationMetricsResponse>('/evaluation/metrics');
  return data;
}

export async function fetchLeakageAudit() {
  const { data } = await apiClient.get<{
    temporal_cutoff_date: string;
    leakage_audits: EvaluationMetricsResponse['leakage_audits'];
    dataset_manifest_sha256: Record<string, string>;
    sources: Record<string, string>;
  }>('/evaluation/leakage-audit');
  return data;
}

export async function fetchEvalReportMarkdown(): Promise<string> {
  const { data } = await apiClient.get<string>('/evaluation/report', { responseType: 'text' });
  return data;
}

export async function fetchDatasets() {
  const { data } = await apiClient.get<{ count: number; datasets: Record<string, unknown>[] }>('/datasets');
  return data;
}

export interface DataSource {
  category: string;
  name: string;
  detail: string;
  url: string;
  licence: string;
}

/** Provenance for every external dataset and service behind the predictions. */
export async function fetchDataSources() {
  const { data } = await apiClient.get<{ count: number; sources: DataSource[] }>(
    '/evaluation/data-sources',
  );
  return data;
}

export interface CompoundRecord {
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

/** Resolve a compound to identity, computed properties, and a 3D conformer. */
export async function resolveCompound(query: string, includeConformer = true) {
  const { data } = await apiClient.get<CompoundRecord>('/compounds/resolve', {
    params: { query, include_conformer: includeConformer },
  });
  return data;
}

export async function fetchCompoundConformer(compoundId: number) {
  const { data } = await apiClient.get<string>(`/compounds/${compoundId}/conformer`, {
    responseType: 'text',
  });
  return data;
}

export async function fetchEvidence(params?: { mutation?: string; domain?: string; source?: string; limit?: number }) {
  const { data } = await apiClient.get<{ count: number; records: Record<string, unknown>[] }>('/evidence', { params });
  return data;
}

export async function fetchAuditLogs(limit = 50) {
  const { data } = await apiClient.get<{
    logs: { id: string; event_type: string; actor: string; detail: Record<string, unknown>; created_at: string }[];
  }>('/audit/logs', { params: { limit } });
  return data.logs;
}

export async function fetchBioNeMoStatus(): Promise<BioNeMoStatusResponse> {
  const { data } = await apiClient.get<BioNeMoStatusResponse>('/bionemo/status');
  return data;
}

export async function runBioNeMoDiffDock(payload: {
  pdb_id: '6M0J' | '6VXX';
  chain_id?: string;
  site_start?: number;
  site_end?: number;
  ligand?: string;
  ligand_preset?: 'nirmatrelvir' | 'camostat' | 'aspirin_control';
  ligand_file_type?: 'txt' | 'sdf' | 'mol2';
  num_poses?: number;
}): Promise<DiffDockResponse> {
  const { data } = await apiClient.post<DiffDockResponse>('/bionemo/diffdock', payload);
  return data;
}

export async function runBioNeMoGenMol(payload: {
  smiles: string;
  num_molecules?: number;
  temperature?: number;
  noise?: number;
  scoring?: 'QED' | 'LogP';
  unique?: boolean;
  filter_substructure?: boolean;
}): Promise<GenMolResponse> {
  const { data } = await apiClient.post<GenMolResponse>('/bionemo/genmol', payload);
  return data;
}

export async function fetchAuthMe() {
  const { data } = await apiClient.get<{
    user_id: string;
    email: string | null;
    role: string;
    full_name: string | null;
  }>('/auth/me');
  return data;
}

export async function fetchChatStatus(): Promise<AblyStatusResponse> {
  const { data } = await apiClient.get<AblyStatusResponse>('/chat/status');
  return data;
}

export async function mintAblyChatToken(payload?: {
  client_id?: string;
  display_name?: string;
}): Promise<Record<string, unknown>> {
  const { data } = await apiClient.post<Record<string, unknown>>('/chat/token', payload ?? {});
  return data;
}

export async function fetchChatRooms(): Promise<{ rooms: ChatRoom[]; ably_enabled: boolean }> {
  const { data } = await apiClient.get<{ rooms: ChatRoom[]; ably_enabled: boolean }>('/chat/rooms');
  return data;
}

export async function createChatRoom(payload: {
  name: string;
  topic?: string;
  description?: string;
  room_id?: string;
  created_by?: string;
}): Promise<ChatRoom> {
  const { data } = await apiClient.post<ChatRoom>('/chat/rooms', payload);
  return data;
}

export async function fetchChatMessages(
  roomId: string,
  limit = 80,
): Promise<{ room: ChatRoom; count: number; messages: ChatMessage[] }> {
  const { data } = await apiClient.get<{ room: ChatRoom; count: number; messages: ChatMessage[] }>(
    `/chat/rooms/${roomId}/messages`,
    { params: { limit } },
  );
  return data;
}

export async function sendChatMessage(
  roomId: string,
  payload: {
    content: string;
    message_type?: 'text' | 'finding' | 'system';
    sender_id?: string;
    sender_name?: string;
    sender_role?: string;
    sender_org?: string | null;
    reply_to_id?: string | null;
    attachment?: ChatAttachment | null;
  },
): Promise<{ message: ChatMessage; ably_channel: string; realtime_published: boolean }> {
  const { data } = await apiClient.post<{
    message: ChatMessage;
    ably_channel: string;
    realtime_published: boolean;
  }>(`/chat/rooms/${roomId}/messages`, payload);
  return data;
}

export async function toggleChatReaction(
  roomId: string,
  messageId: string,
  reaction: ChatReactionKey,
  actorId?: string,
): Promise<{ message: ChatMessage; realtime_published: boolean }> {
  const { data } = await apiClient.post<{ message: ChatMessage; realtime_published: boolean }>(
    `/chat/rooms/${roomId}/messages/${messageId}/reactions`,
    { reaction, actor_id: actorId },
  );
  return data;
}
