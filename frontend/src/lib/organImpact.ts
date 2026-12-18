import { useMemo } from 'react';
import { solveCoupledOrganOde } from '@/lib/odeEngine';
import { useOpasStore } from '@/store/useOpasStore';
import type { OrganId } from '@/types/opas';

export const ORGAN_IDS: OrganId[] = ['nasal', 'lung', 'gut', 'cns', 'liver'];

export type ImpactLevel = 'high' | 'moderate' | 'low' | 'none';

export interface OrganImpact {
  /** Peak pathogen load the simulation reaches in this organ. */
  load: number;
  /** This organ's load against the worst-hit organ's, 0..1: which compartments carry the infection. */
  share: number;
  /** How strongly the organ glows, 0..1: `share` damped when the whole run stays mild. */
  tint: number;
  level: ImpactLevel;
  /** Colour of that glow and of the matching dot in the controls. */
  color: string;
}

export type OrganImpactMap = Record<OrganId, OrganImpact>;

/**
 * Under this peak load nothing replicated: the run only decays the seeded
 * inoculum (a cleared infection peaks at 0.05), so no organ is marked.
 */
const NOISE_FLOOR = 0.08;
/** Peak load of a typical wild-type run; at or above it the colour reaches full strength. */
const REFERENCE_LOAD = 0.6;
const HIGH = 0.66;
const MODERATE = 0.33;
const LOW = 0.12;

/**
 * Warmer as more of the infection sits in the organ, so the worst-hit ones
 * stand out among several affected at once.
 */
const LEVEL_COLOR: Record<ImpactLevel, string> = {
  high: '#ef4444',
  moderate: '#f97316',
  low: '#f59e0b',
  none: '#f59e0b',
};

export function impactColor(level: ImpactLevel): string {
  return LEVEL_COLOR[level];
}

export const EMPTY_IMPACT: OrganImpactMap = Object.fromEntries(
  ORGAN_IDS.map((id) => [id, { load: 0, share: 0, tint: 0, level: 'none' as ImpactLevel, color: '#f59e0b' }]),
) as OrganImpactMap;

/**
 * Turn the simulation's per-organ peak loads into "how affected is this organ".
 *
 * `share` answers which compartments the pathogen reaches, so the worst-hit one
 * is always 1. `tint` additionally fades with the absolute load, so a variant
 * that barely replicates does not paint the body as brightly as a severe one.
 */
export function impactFromPeaks(peaks: Partial<Record<OrganId, number>> | undefined): OrganImpactMap {
  if (!peaks) return EMPTY_IMPACT;
  const loads = ORGAN_IDS.map((id) => (Number.isFinite(peaks[id]) ? Math.max(0, peaks[id] as number) : 0));
  const max = Math.max(...loads);
  if (max <= NOISE_FLOOR) return EMPTY_IMPACT;
  const severity = Math.min(1, max / REFERENCE_LOAD);

  const out = {} as OrganImpactMap;
  ORGAN_IDS.forEach((id, i) => {
    const share = Math.min(1, loads[i] / max);
    const level: ImpactLevel =
      share >= HIGH ? 'high' : share >= MODERATE ? 'moderate' : share >= LOW ? 'low' : 'none';
    out[id] = {
      load: loads[i],
      share,
      tint: level === 'none' ? 0 : share * severity,
      level,
      color: LEVEL_COLOR[level],
    };
  });
  return out;
}

export function impactLabel(level: ImpactLevel): string {
  return level === 'high' ? 'Heavily affected' : level === 'moderate' ? 'Affected' : level === 'low' ? 'Lightly affected' : 'Not affected';
}

/**
 * Which organs the current pathogen reaches, from the backend's coupled ODE run
 * when it is connected and from the local engine otherwise. Both use the same
 * inputs as the kinetics panels, so the 3D model and the charts agree.
 *
 * Pass `enabled: false` where there is no pathogen context (the landing page):
 * the local solve is then skipped and nothing is marked.
 */
export function useOrganImpact(enabled = true): OrganImpactMap {
  const backendOde = useOpasStore((s) => s.backendOde);
  const mutations = useOpasStore((s) => s.mutations);
  const selectedMutationId = useOpasStore((s) => s.selectedMutationId);
  const affinityMult = useOpasStore((s) => s.affinityMult);
  const neutralization = useOpasStore((s) => s.neutralization);
  const abTiter = useOpasStore((s) => s.abTiter);
  const spilloverMult = useOpasStore((s) => s.spilloverMult);

  const mutation = mutations.find((m) => m.id === selectedMutationId) ?? mutations[0];
  const escapeFactor = mutation ? mutation.escapeProbability * 0.85 : 0.4;
  const viabilityFactor = mutation ? mutation.viabilityScore : 0.85;
  const backendPeaks = backendOde?.summary.peaks;

  return useMemo(() => {
    if (!enabled) return EMPTY_IMPACT;
    if (backendPeaks) return impactFromPeaks(backendPeaks);
    const { summary } = solveCoupledOrganOde({
      affinityMult,
      neutralization,
      abTiter,
      spilloverMult,
      escapeFactor,
      viabilityFactor,
    });
    return impactFromPeaks(summary.peaks);
  }, [enabled, backendPeaks, affinityMult, neutralization, abTiter, spilloverMult, escapeFactor, viabilityFactor]);
}
