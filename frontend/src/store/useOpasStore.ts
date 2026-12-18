import { create } from 'zustand';
import type {
  AnatomicalLayerState,
  LevelId,
  MutationAnalysis,
  OdeSummaryMetrics,
  OdeTimePoint,
  OrganId,
  PathogenMode,
} from '@/types/opas';
import { getLayerPreset, SAMPLE_BLIND_FASTA } from '@/lib/referenceData';
import { parseAndAnalyzeFasta } from '@/lib/fastaParser';
import { applySiteLanguage, getStoredLanguage } from '@/lib/translate';
import { hydratedLayers, layersForStorage, readTwinSettings, writeTwinSettings } from '@/lib/viewSettings';
import {
  fetchBackendConservedTargets,
  fetchBackendHealth,
  fetchBackendOrganTropism,
  postAnalyzeFastaFile,
  postAnalyzeFastaText,
  postAnalyzeSampleBlindFasta,
  postRunBackendSimulation,
  type BackendFastaJobResponse,
  type BackendSimulationResponse,
  type BackendTargetRegion,
  type BackendTropismResponse,
  type PathogenIdentifyResponse,
  type SavedSimulationRun,
} from '@/lib/api';

const IDENTIFY_SESSION_KEY = 'opas.pathogenIdentify.v1';

interface SavedIdentifySession {
  form: Record<string, string>;
  result: PathogenIdentifyResponse | null;
}

function readIdentifySession(): SavedIdentifySession {
  try {
    const raw = window.sessionStorage.getItem(IDENTIFY_SESSION_KEY);
    if (!raw) return { form: {}, result: null };
    const parsed = JSON.parse(raw) as Partial<SavedIdentifySession>;
    return {
      form: parsed.form && typeof parsed.form === 'object' ? parsed.form : {},
      result: parsed.result ?? null,
    };
  } catch {
    return { form: {}, result: null };
  }
}

function writeIdentifySession(data: SavedIdentifySession): void {
  try {
    if (Object.keys(data.form).length === 0 && data.result === null) {
      window.sessionStorage.removeItem(IDENTIFY_SESSION_KEY);
    } else {
      window.sessionStorage.setItem(IDENTIFY_SESSION_KEY, JSON.stringify(data));
    }
  } catch {
    // Ignore storage quota/privacy-mode errors
  }
}

/** The server's own measurement of the run, for the live stage gate. */
function readStageTiming(job: BackendFastaJobResponse) {
  const s = job.summary;
  if (s.processing_ms == null) return null;
  return {
    records: s.total_records,
    processingMs: s.processing_ms,
    recordsPerSecond: s.records_per_second ?? 0,
    gateSeconds: s.stage_gate_seconds ?? 10,
    withinGate: s.within_stage_gate ?? s.processing_ms <= 10_000,
  };
}

function mapBackendSimToSeries(res: BackendSimulationResponse): {
  series: OdeTimePoint[];
  summary: OdeSummaryMetrics;
  solverMs?: number;
  solverBudgetMs?: number;
} {
  const sim = res.simulation;
  const hours = sim.time_hours || [];
  const step = Math.max(1, Math.floor(hours.length / 40));
  const series: OdeTimePoint[] = [];

  for (let i = 0; i < hours.length; i += step) {
    series.push({
      hour: Math.round(hours[i]),
      nasal: Number((sim.organs.nasal?.pathogen_load[i] ?? 0).toFixed(3)),
      lung: Number((sim.organs.lung?.pathogen_load[i] ?? 0).toFixed(3)),
      gut: Number((sim.organs.gut?.pathogen_load[i] ?? 0).toFixed(3)),
      cns: Number((sim.organs.cns?.pathogen_load[i] ?? 0).toFixed(3)),
      liver: Number((sim.organs.liver?.pathogen_load[i] ?? 0).toFixed(3)),
      antibody: Number((sim.immune_pressure?.[i] ?? 0).toFixed(3)),
    });
  }

  const m = sim.organ_metrics || {};
  return {
    series,
    solverMs: res.solver_ms,
    solverBudgetMs: res.solver_budget_ms,
    summary: {
      peaks: {
        nasal: m.nasal?.peak_load ?? 0,
        lung: m.lung?.peak_load ?? 0,
        gut: m.gut?.peak_load ?? 0,
        cns: m.cns?.peak_load ?? 0,
        liver: m.liver?.peak_load ?? 0,
      },
      aucs: {
        nasal: m.nasal?.auc ?? 0,
        lung: m.lung?.auc ?? 0,
        gut: m.gut?.auc ?? 0,
        cns: m.cns?.auc ?? 0,
        liver: m.liver?.auc ?? 0,
      },
      timeToPeakHours: {
        nasal: Math.round(m.nasal?.time_to_peak_hours ?? 0),
        lung: Math.round(m.lung?.time_to_peak_hours ?? 0),
        gut: Math.round(m.gut?.time_to_peak_hours ?? 0),
        cns: Math.round(m.cns?.time_to_peak_hours ?? 0),
        liver: Math.round(m.liver?.time_to_peak_hours ?? 0),
      },
    },
  };
}

function mapBackendJobToMutations(job: BackendFastaJobResponse): MutationAnalysis[] {
  const out: MutationAnalysis[] = [];
  for (const seq of job.sequences || []) {
    const tier =
      seq.classification === 'threat'
        ? 'THREAT'
        : seq.classification === 'neutral_decoy'
          ? 'DECOY'
          : 'UNCERTAIN';

    if (seq.mutations && seq.mutations.length > 0) {
      for (const m of seq.mutations) {
        out.push({
          id: `${seq.record_id}-${m.mutation}`,
          sequenceId: seq.record_id,
          mutationCode: m.mutation,
          position: m.site,
          wtResidue: m.wt_aa,
          mutResidue: m.mut_aa,
          isSynonymous: m.wt_aa === m.mut_aa,
          escapeProbability: Number((m.escape_score ?? seq.aggregate_escape_risk).toFixed(2)),
          viabilityScore: Number((m.viability_score ?? seq.viability_score).toFixed(2)),
          compositeRisk: Number(((m.escape_score ?? seq.aggregate_escape_risk) * seq.viability_score).toFixed(2)),
          affinityShift: Number((seq.receptor_affinity_multiplier ?? 1.0).toFixed(2)),
          tier,
          uncertainty: tier === 'UNCERTAIN' ? 0.13 : 0.04,
          primaryOrgan: seq.receptor_affinity_multiplier > 1.25 ? 'lung' : 'nasal',
          rationale: {
            fitnessComponent: seq.viability_score,
            accessibilityComponent: seq.aggregate_escape_risk,
            dissimilarityComponent: seq.neutralization_escape_factor,
            interfaceProximity: Math.min(1, seq.receptor_affinity_multiplier / 2),
          },
          provenance: seq.rationale?.[0] || `FastAPI ESM-2 (${seq.pathogen_match})`,
        });
      }
    } else {
      out.push({
        id: `${seq.record_id}-summary`,
        sequenceId: seq.record_id,
        mutationCode: seq.classification === 'neutral_decoy' ? 'Neutral / Synonymous' : seq.risk_category,
        position: 331,
        wtResidue: 'W',
        mutResidue: 'T',
        isSynonymous: seq.classification === 'neutral_decoy',
        escapeProbability: Number(seq.aggregate_escape_risk.toFixed(2)),
        viabilityScore: Number(seq.viability_score.toFixed(2)),
        compositeRisk: Number((seq.aggregate_escape_risk * seq.viability_score).toFixed(2)),
        affinityShift: Number((seq.receptor_affinity_multiplier ?? 1.0).toFixed(2)),
        tier,
        uncertainty: 0.03,
        primaryOrgan: 'nasal',
        rationale: {
          fitnessComponent: seq.viability_score,
          accessibilityComponent: seq.aggregate_escape_risk,
          dissimilarityComponent: seq.neutralization_escape_factor,
          interfaceProximity: 0.25,
        },
        provenance: seq.rationale?.[0] || `FastAPI (${seq.pathogen_match})`,
      });
    }
  }
  return out;
}

interface OpasState {
  language: string;
  setLanguage: (code: string) => void;
  assistantOpen: boolean;
  setAssistantOpen: (open: boolean) => void;
  toggleAssistant: () => void;

  backendOnline: boolean;
  backendLabel: string;
  isAnalyzing: boolean;
  lastJobId: string | null;
  lastSimulationId: string | null;

  pathogenMode: PathogenMode;
  cutoffDate: string;
  rawFasta: string;
  fastaError: string | null;
  mutations: MutationAnalysis[];
  /** null until an analysis has produced mutations to select from. */
  selectedMutationId: string | null;

  layers: AnatomicalLayerState[];
  selectedOrgan: OrganId;
  organOnly: boolean;
  organInBody: boolean;
  anatomyPreset: 'clinical_focus' | 'skin_surface' | 'full_peel' | 'neuro_respiratory';
  evidenceTimelineYear: string;

  affinityMult: number;
  neutralization: number;
  abTiter: number;
  spilloverMult: number;
  scrubHour: number;
  backendOde: { series: OdeTimePoint[]; summary: OdeSummaryMetrics; solverMs?: number; solverBudgetMs?: number } | null;
  /** Measured timing of the last blind-FASTA run, for the live stage gate. */
  stageTiming: { records: number; processingMs: number; recordsPerSecond: number; gateSeconds: number; withinGate: boolean } | null;
  /** Live reference data; null means the bundled fallback is in use. */
  backendTropism: BackendTropismResponse | null;
  backendTargets: BackendTargetRegion[] | null;

  pathogenIdentifyForm: Record<string, string>;
  pathogenIdentifyResult: PathogenIdentifyResponse | null;

  checkBackendHealth: () => Promise<void>;
  loadBackendReference: () => Promise<void>;
  setPathogenMode: (mode: PathogenMode) => void;
  setSelectedOrgan: (organ: OrganId) => void;
  isolateOrgan: (organ: OrganId) => void;
  showWholeBody: () => void;
  setOrganInBody: (inBody: boolean) => void;
  setSelectedMutationId: (id: string) => void;
  toggleLayerVisible: (id: LevelId) => void;
  setLayerOpacity: (id: LevelId, opacity: number) => void;
  applyAnatomyPreset: (preset: 'clinical_focus' | 'skin_surface' | 'full_peel' | 'neuro_respiratory') => void;
  setEvidenceTimelineYear: (year: string) => void;
  setOdeParam: (key: 'affinityMult' | 'neutralization' | 'abTiter' | 'spilloverMult' | 'scrubHour', value: number) => void;
  syncBackendOde: () => Promise<void>;
  loadSavedSimulation: (run: SavedSimulationRun) => Promise<void>;
  analyzeFastaText: (text: string) => Promise<void>;
  analyzeFastaFileUpload: (file: File) => Promise<void>;
  runSampleStageTest: () => Promise<void>;
  resetSampleFasta: () => void;
  setPathogenIdentifyField: (key: string, value: string) => void;
  setPathogenIdentifyResult: (result: PathogenIdentifyResponse | null) => void;
  loadPathogenIdentifyEntry: (form: Record<string, string>, result: PathogenIdentifyResponse | null) => void;
  resetPathogenIdentify: () => void;
}

let odeTimer: number | undefined;
// At most one backend solve in flight, and at most one waiting behind it. Several
// store actions ask for a fresh solve at once (page load fired ~27); each is
// CPU-bound on the server, so overlapping them made every one of them slow.
let odeInFlight = false;
let odeQueued = false;

async function solveBackendOdeOnce(
  get: () => OpasState,
  set: (partial: Partial<OpasState>) => void,
): Promise<void> {
  const state = get();
  if (!state.backendOnline) return;
  const mut = state.mutations.find((m) => m.id === state.selectedMutationId) ?? state.mutations[0];
  try {
    const res = await postRunBackendSimulation({
      pathogen_profile: state.pathogenMode === 'bacterial_amr' ? 'bacterial_amr' : 'sars_cov_2_spike',
      receptor_affinity: state.affinityMult,
      neutralization_rate: Math.max(0.05, state.neutralization * 0.35),
      antibody_escape: mut ? mut.escapeProbability * 0.85 : 0.25,
      viability_factor: mut ? mut.viabilityScore : 0.9,
      systemic_transfer_scale: state.spilloverMult,
      horizon_hours: 240,
    });
    set({ backendOde: mapBackendSimToSeries(res) });
  } catch {
    // keep local RK4 engine seamlessly
  }
}

const initialIdentify = typeof window !== 'undefined' ? readIdentifySession() : { form: {}, result: null };

export const useOpasStore = create<OpasState>((set, get) => ({
  language: getStoredLanguage(),
  setLanguage: (code) => {
    set({ language: code });
    void applySiteLanguage(code);
  },
  assistantOpen: false,
  setAssistantOpen: (open) => set({ assistantOpen: open }),
  toggleAssistant: () => set((s) => ({ assistantOpen: !s.assistantOpen })),

  backendOnline: false,
  backendLabel: 'Local Engine',
  isAnalyzing: false,
  lastJobId: null,
  lastSimulationId: null,

  pathogenMode: 'viral',
  cutoffDate: '2021-10-31',
  rawFasta: SAMPLE_BLIND_FASTA,
  fastaError: null,
  mutations: [],
  selectedMutationId: null,

  layers: hydratedLayers(),
  selectedOrgan: 'lung',
  organOnly: false,
  organInBody: readTwinSettings().organInBody ?? false,
  anatomyPreset: readTwinSettings().anatomyPreset ?? 'clinical_focus',
  evidenceTimelineYear: '2021-10 (Pre-Omicron Cutoff)',

  affinityMult: 1.35,
  neutralization: 1.0,
  abTiter: 0.25,
  spilloverMult: 1.0,
  scrubHour: 72,
  backendOde: null,
  stageTiming: null,
  backendTropism: null,
  backendTargets: null,

  pathogenIdentifyForm: initialIdentify.form,
  pathogenIdentifyResult: initialIdentify.result,

  checkBackendHealth: async () => {
    try {
      const h = await fetchBackendHealth();
      const online = h.status === 'ok';
      set({
        backendOnline: online,
        backendLabel: `FastAPI Connected (${h.db_backend})`,
        cutoffDate: h.temporal_cutoff_date || '2021-10-31',
      });
      if (online) {
        void get().loadBackendReference();
        // Without this the simulation pages show the local engine's curves
        // until the user first touches a control; solve once up front so what
        // they land on already came from the backend.
        void get().syncBackendOde();
      }
    } catch {
      set({ backendOnline: false, backendLabel: 'Local Fallback Mode' });
    }
  },

  /**
   * Pull the reference data the backend computes -- organ tropism from HPA and
   * GTEx expression, and conserved target regions scored from pre-cutoff data.
   *
   * Both are optional: the bundled tables in referenceData.ts stand in when the
   * backend is unreachable, so the workspace still demonstrates without it.
   * Each call is settled independently so one slow endpoint cannot deny the
   * other's result.
   */
  loadBackendReference: async () => {
    const [tropism, targets] = await Promise.allSettled([
      fetchBackendOrganTropism('sars_cov_2_spike', get().affinityMult),
      fetchBackendConservedTargets(8),
    ]);
    if (tropism.status === 'fulfilled') {
      set({ backendTropism: tropism.value });
    }
    if (targets.status === 'fulfilled') {
      set({ backendTargets: targets.value.target_regions ?? null });
    }
  },

  setPathogenMode: (pathogenMode) => set({ pathogenMode }),
  setSelectedOrgan: (selectedOrgan) => set({ selectedOrgan }),
  isolateOrgan: (selectedOrgan) => set({ selectedOrgan, organOnly: true }),
  showWholeBody: () => set({ organOnly: false }),
  setOrganInBody: (organInBody) => {
    writeTwinSettings({ organInBody });
    set({ organInBody });
  },
  setSelectedMutationId: (selectedMutationId) => {
    set((state) => {
      const mut = state.mutations.find((m) => m.id === selectedMutationId);
      return {
        selectedMutationId,
        selectedOrgan: mut ? mut.primaryOrgan : state.selectedOrgan,
        affinityMult: mut ? mut.affinityShift : state.affinityMult,
      };
    });
    void get().syncBackendOde();
  },

  toggleLayerVisible: (id) =>
    set((state) => {
      const layers = state.layers.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l));
      writeTwinSettings({ layers: layersForStorage(layers) });
      return { layers };
    }),

  setLayerOpacity: (id, opacity) =>
    set((state) => {
      const layers = state.layers.map((l) =>
        l.id === id ? { ...l, opacity, visible: opacity > 0 } : l,
      );
      writeTwinSettings({ layers: layersForStorage(layers) });
      return { layers };
    }),

  applyAnatomyPreset: (preset) =>
    set((state) => {
      const map = getLayerPreset(preset);
      const layers = state.layers.map((l) => ({
        ...l,
        visible: map[l.id].visible,
        opacity: map[l.id].opacity,
      }));
      writeTwinSettings({ anatomyPreset: preset, layers: layersForStorage(layers) });
      return { anatomyPreset: preset, layers };
    }),

  setEvidenceTimelineYear: (evidenceTimelineYear) => set({ evidenceTimelineYear }),

  setOdeParam: (key, value) => {
    set({ [key]: value } as Partial<OpasState>);
    if (key !== 'scrubHour') {
      window.clearTimeout(odeTimer);
      odeTimer = window.setTimeout(() => {
        void get().syncBackendOde();
      }, 150);
    }
  },

  syncBackendOde: async () => {
    if (odeInFlight) {
      odeQueued = true;
      return;
    }
    odeInFlight = true;
    try {
      do {
        odeQueued = false;
        await solveBackendOdeOnce(get, set);
      } while (odeQueued);
    } finally {
      odeInFlight = false;
    }
  },

  loadSavedSimulation: async (run) => {
    window.clearTimeout(odeTimer);
    const params = run.parameters ?? {};
    const affRaw = Number(params.receptor_affinity);
    const neutRaw = Number(params.neutralization_rate);
    const escRaw = Number(params.antibody_escape);
    const viabRaw = Number(params.viability_factor);

    const nextAffinity = Number.isFinite(affRaw) ? Math.min(3.0, Math.max(0.2, affRaw)) : get().affinityMult;
    const nextNeut = Number.isFinite(neutRaw)
      ? Math.min(2.5, Math.max(0, Math.round((neutRaw / 0.35) * 20) / 20))
      : get().neutralization;
    const nextMode: PathogenMode = run.pathogen_profile === 'bacterial_amr' ? 'bacterial_amr' : 'viral';
    const validOrgans: OrganId[] = ['nasal', 'lung', 'gut', 'cns', 'liver'];
    const nextOrgan = validOrgans.includes(run.dominant_organ as OrganId)
      ? (run.dominant_organ as OrganId)
      : get().selectedOrgan;

    set({
      affinityMult: nextAffinity,
      neutralization: nextNeut,
      pathogenMode: nextMode,
      selectedOrgan: nextOrgan,
    });

    if (!get().backendOnline) return;
    try {
      const mut = get().mutations.find((m) => m.id === get().selectedMutationId) ?? get().mutations[0];
      const res = await postRunBackendSimulation({
        pathogen_profile: run.pathogen_profile || (nextMode === 'bacterial_amr' ? 'bacterial_amr' : 'sars_cov_2_spike'),
        receptor_affinity: nextAffinity,
        neutralization_rate: Number.isFinite(neutRaw) ? neutRaw : Math.max(0.05, nextNeut * 0.35),
        antibody_escape: Number.isFinite(escRaw) ? escRaw : mut ? mut.escapeProbability * 0.85 : 0.25,
        viability_factor: Number.isFinite(viabRaw) ? viabRaw : mut ? mut.viabilityScore : 0.9,
        systemic_transfer_scale: get().spilloverMult,
        horizon_hours: 240,
      });
      set({
        backendOde: mapBackendSimToSeries(res),
        lastSimulationId: res.simulation_id ?? run.id,
      });
    } catch {
      // keep local RK4 engine seamlessly
    }
  },

  analyzeFastaText: async (text) => {
    set({ isAnalyzing: true, rawFasta: text, fastaError: null });
    try {
      const job = await postAnalyzeFastaText({
        filename: 'opas_input.fasta',
        fasta_content: text,
        neutralization_rate: Math.max(0.05, get().neutralization * 0.35),
        horizon_hours: 240,
      });
      const mapped = mapBackendJobToMutations(job);
      const lead = mapped[0];
      set({
        backendOnline: true,
        isAnalyzing: false,
        lastJobId: job.job_id,
        lastSimulationId: job.live_organ_simulation?.simulation_id ?? null,
        mutations: mapped,
        selectedMutationId: lead ? lead.id : '',
        selectedOrgan: lead ? lead.primaryOrgan : 'nasal',
        affinityMult: lead ? lead.affinityShift : 1.0,
        backendOde: job.live_organ_simulation ? mapBackendSimToSeries(job.live_organ_simulation) : null,
        stageTiming: readStageTiming(job),
      });
      return;
    } catch {
      // Fallback to client-side Biopython-compatible parser when backend is offline
      const parsed = parseAndAnalyzeFasta(text);
      if (!parsed.valid) {
        set({ isAnalyzing: false, fastaError: parsed.errorMessage ?? 'Invalid FASTA format.' });
        return;
      }
      const nextMut = parsed.mutations[0];
      set({
        isAnalyzing: false,
        fastaError: null,
        mutations: parsed.mutations,
        selectedMutationId: nextMut ? nextMut.id : '',
        selectedOrgan: nextMut ? nextMut.primaryOrgan : 'nasal',
        affinityMult: nextMut ? nextMut.affinityShift : 1.0,
        backendOde: null,
        lastSimulationId: null,
        stageTiming: null,
      });
    }
  },

  analyzeFastaFileUpload: async (file) => {
    const text = await file.text();
    set({ isAnalyzing: true, rawFasta: text, fastaError: null });
    try {
      const job = await postAnalyzeFastaFile(file, Math.max(0.05, get().neutralization * 0.35), 240);
      const mapped = mapBackendJobToMutations(job);
      const lead = mapped[0];
      set({
        backendOnline: true,
        isAnalyzing: false,
        lastJobId: job.job_id,
        lastSimulationId: job.live_organ_simulation?.simulation_id ?? null,
        mutations: mapped,
        selectedMutationId: lead ? lead.id : '',
        selectedOrgan: lead ? lead.primaryOrgan : 'nasal',
        affinityMult: lead ? lead.affinityShift : 1.0,
        backendOde: job.live_organ_simulation ? mapBackendSimToSeries(job.live_organ_simulation) : null,
        stageTiming: readStageTiming(job),
      });
    } catch {
      await get().analyzeFastaText(text);
    }
  },

  runSampleStageTest: async () => {
    set({ isAnalyzing: true, fastaError: null });
    try {
      const job = await postAnalyzeSampleBlindFasta(Math.max(0.05, get().neutralization * 0.35));
      const mapped = mapBackendJobToMutations(job);
      const lead = mapped[0];
      set({
        backendOnline: true,
        isAnalyzing: false,
        lastJobId: job.job_id,
        lastSimulationId: job.live_organ_simulation?.simulation_id ?? null,
        mutations: mapped,
        selectedMutationId: lead ? lead.id : '',
        selectedOrgan: lead ? lead.primaryOrgan : 'nasal',
        affinityMult: lead ? lead.affinityShift : 1.0,
        backendOde: job.live_organ_simulation ? mapBackendSimToSeries(job.live_organ_simulation) : null,
        stageTiming: readStageTiming(job),
      });
    } catch {
      await get().analyzeFastaText(SAMPLE_BLIND_FASTA);
    }
  },

  resetSampleFasta: () =>
    set({
      rawFasta: SAMPLE_BLIND_FASTA,
      fastaError: null,
      mutations: [],
      selectedMutationId: null,
      backendOde: null,
      lastSimulationId: null,
    }),

  setPathogenIdentifyField: (key, value) =>
    set((state) => {
      const form = { ...state.pathogenIdentifyForm, [key]: value };
      writeIdentifySession({ form, result: state.pathogenIdentifyResult });
      return { pathogenIdentifyForm: form };
    }),

  setPathogenIdentifyResult: (result) =>
    set((state) => {
      writeIdentifySession({ form: state.pathogenIdentifyForm, result });
      return { pathogenIdentifyResult: result };
    }),

  loadPathogenIdentifyEntry: (form, result) => {
    writeIdentifySession({ form, result });
    set({ pathogenIdentifyForm: form, pathogenIdentifyResult: result });
  },

  resetPathogenIdentify: () => {
    writeIdentifySession({ form: {}, result: null });
    set({ pathogenIdentifyForm: {}, pathogenIdentifyResult: null });
  },
}));
