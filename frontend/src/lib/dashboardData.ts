import { useEffect, useState } from 'react';
import {
  fetchBackendConservedTargets,
  fetchBackendEvaluationMetrics,
  fetchBackendHealth,
  fetchBackendLeakageAudit,
  fetchBackendOrganTropism,
} from '@/lib/api';
import { CONSERVED_VULNERABILITIES } from '@/lib/referenceData';
import type { OrganId, PathogenMode } from '@/types/opas';

type Rec = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const rec = (v: unknown): Rec => (v && typeof v === 'object' ? (v as Rec) : {});

export interface TargetSite {
  label: string;
  range: string;
  /** 0..1 */
  conservation: number;
  /** 0..1 */
  escape: number;
  note: string;
}

export interface OrganTropism {
  /** Receptor-mapped entry index from the backend. */
  index: number;
  /** Share of the five-organ total, in percent. */
  share: number;
  receptors: { gene: string; value: number }[];
}

export interface DashboardBackend {
  auroc: number | null;
  randomAuroc: number | null;
  recallTop: number | null;
  benchmarkLabel: string;
  leakage: { passed: boolean; detail: string } | null;
  artifactsReady: boolean | null;
  targets: TargetSite[];
  /** True when the targets came from the backend rather than the built-in fallback. */
  targetsLive: boolean;
  tropism: Partial<Record<OrganId, OrganTropism>>;
}

const FALLBACK_TARGETS: TargetSite[] = CONSERVED_VULNERABILITIES.map((v) => ({
  label: v.siteLabel,
  range: v.residueRange,
  conservation: v.conservationPreCutoff,
  escape: v.meanEscapeProb,
  note: v.recommendedRole,
}));

const EMPTY: DashboardBackend = {
  auroc: null,
  randomAuroc: null,
  recallTop: null,
  benchmarkLabel: '',
  leakage: null,
  artifactsReady: null,
  targets: FALLBACK_TARGETS,
  targetsLive: false,
  tropism: {},
};

const ORGANS: OrganId[] = ['nasal', 'lung', 'gut', 'cns', 'liver'];

/**
 * Everything the dashboard shows that comes from the FastAPI backend: the
 * temporal-holdout score for the chosen pathogen, the leakage audit, the
 * conserved Spike targets, and receptor-mapped organ tropism. Each piece
 * arrives on its own, so one failing endpoint never blanks the others.
 */
export function useDashboardBackend(online: boolean, mode: PathogenMode, affinity: number): DashboardBackend {
  const [stat, setStat] = useState<Omit<DashboardBackend, 'tropism'>>(() => {
    const { tropism: _unused, ...rest } = EMPTY;
    void _unused;
    return rest;
  });
  const [tropism, setTropism] = useState<DashboardBackend['tropism']>({});

  useEffect(() => {
    if (!online) {
      const { tropism: _unused, ...rest } = EMPTY;
      void _unused;
      setStat(rest);
      return;
    }
    let cancelled = false;
    void Promise.allSettled([
      fetchBackendEvaluationMetrics(),
      fetchBackendLeakageAudit(),
      fetchBackendConservedTargets(6),
      fetchBackendHealth(),
    ]).then(([metrics, leakage, targets, health]) => {
      if (cancelled) return;
      const next: Omit<DashboardBackend, 'tropism'> = {
        auroc: null,
        randomAuroc: null,
        recallTop: null,
        benchmarkLabel: '',
        leakage: null,
        artifactsReady: health.status === 'fulfilled' ? health.value.artifacts_ready : null,
        targets: FALLBACK_TARGETS,
        targetsLive: false,
      };

      if (metrics.status === 'fulfilled') {
        const benchmarks = rec(rec(metrics.value).benchmarks);
        const bacterial = mode === 'bacterial_amr';
        const b = bacterial
          ? rec(rec(benchmarks.bacterial_ndaro_amr_holdout).protein_group_holdout_metrics)
          : rec(benchmarks.temporal_future_voc_holdout);
        next.auroc = num(b.auroc);
        next.randomAuroc = num(rec(b.random_baseline).auroc_mean);
        next.recallTop = num(b.recall_at_top_15pct);
        next.benchmarkLabel = bacterial ? 'NCBI NDARO AMR holdout' : 'Future-variant holdout';
      }

      if (leakage.status === 'fulfilled') {
        const audits = Object.values(rec(rec(leakage.value).leakage_audits)).map(rec);
        if (audits.length > 0) {
          const voc = rec(rec(rec(leakage.value).leakage_audits).voc_temporal_holdout);
          const overlap = num(voc.overlap_count);
          const holdout = num(voc.holdout_count);
          next.leakage = {
            passed: audits.every((a) => a.passed === true),
            detail:
              overlap !== null && holdout !== null
                ? `${overlap} of ${holdout.toLocaleString()} holdout strains overlap`
                : `${audits.length} audits`,
          };
        }
      }

      if (targets.status === 'fulfilled') {
        const regions = rec(targets.value).target_regions;
        if (Array.isArray(regions) && regions.length > 0) {
          next.targets = regions.slice(0, 4).map((r) => {
            const t = rec(r);
            return {
              label: String(t.domain ?? 'Conserved region').replace(/_/g, ' '),
              range: `${t.start_site}-${t.end_site}`,
              conservation: num(t.conservation_score) ?? 0,
              escape: num(t.mean_predicted_escape) ?? 0,
              note: String(t.mechanism_rationale ?? ''),
            };
          });
          next.targetsLive = true;
        }
      }
      setStat(next);
    });
    return () => {
      cancelled = true;
    };
  }, [online, mode]);

  useEffect(() => {
    if (!online) {
      setTropism({});
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const profile = mode === 'bacterial_amr' ? 'bacterial_amr' : 'sars_cov_2_spike';
      fetchBackendOrganTropism(profile, affinity)
        .then((res) => {
          if (cancelled) return;
          const out: DashboardBackend['tropism'] = {};
          for (const o of res.organs) {
            const id = o.organ as OrganId;
            if (!ORGANS.includes(id)) continue;
            out[id] = {
              index: o.tropism_entry_index,
              share: o.relative_tropism_share_pct ?? 0,
              receptors: o.receptor_breakdown.map((r) => ({ gene: r.gene_symbol, value: r.normalized_expression })),
            };
          }
          setTropism(out);
        })
        .catch(() => {
          if (!cancelled) setTropism({});
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [online, mode, affinity]);

  return { ...stat, tropism };
}

// ---------------------------------------------------------------------------
// Sequence composition (the Genomic Sequence panel)
// ---------------------------------------------------------------------------

export interface SequenceStats {
  recordId: string;
  length: number;
  kind: 'nucleotide' | 'protein';
  bars: { label: string; pct: number }[];
  /** First residues of the sequence, for the alignment strip. */
  strip: string[];
}

function parseFasta(raw: string): { id: string; seq: string }[] {
  const out: { id: string; seq: string }[] = [];
  for (const block of raw.split(/^>/m)) {
    const [head, ...rest] = block.split(/\r?\n/);
    const seq = rest.join('').replace(/[^A-Za-z*-]/g, '').toUpperCase();
    if (head !== undefined && seq) out.push({ id: head.trim().split(/\s+/)[0] ?? '', seq });
  }
  return out;
}

export function computeSequenceStats(raw: string, preferredId?: string): SequenceStats | null {
  const records = parseFasta(raw);
  if (records.length === 0) return null;
  const rec0 = records.find((r) => r.id === preferredId) ?? records[0];
  const seq = rec0.seq;
  const counts = new Map<string, number>();
  for (const ch of seq) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  const acgt = ['A', 'C', 'G', 'T', 'U', 'N'].reduce((s, c) => s + (counts.get(c) ?? 0), 0);
  const nucleotide = acgt / seq.length >= 0.9;
  const pct = (n: number) => Math.round((n / seq.length) * 1000) / 10;

  const bars = nucleotide
    ? ['A', 'T', 'G', 'C'].map((b) => ({
        label: b,
        pct: pct((counts.get(b) ?? 0) + (b === 'T' ? (counts.get('U') ?? 0) : 0)),
      }))
    : [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([label, n]) => ({ label, pct: pct(n) }));

  return {
    recordId: rec0.id,
    length: seq.length,
    kind: nucleotide ? 'nucleotide' : 'protein',
    bars,
    strip: seq.slice(0, 14).split(''),
  };
}
