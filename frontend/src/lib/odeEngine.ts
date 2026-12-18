import type {
  OdeSimulationParams,
  OdeSummaryMetrics,
  OdeTimePoint,
  OrganId,
} from '@/types/opas';

const ORGAN_IDS: OrganId[] = ['nasal', 'lung', 'gut', 'cns', 'liver'];
const BASE_TROPISM = [1.2, 1.0, 0.45, 0.15, 0.3];
const CLEARANCE = [0.35, 0.3, 0.4, 0.25, 0.45];

const SPILLOVER: number[][] = [
  [0.0, 0.12, 0.02, 0.03, 0.01],
  [0.05, 0.0, 0.04, 0.02, 0.04],
  [0.0, 0.01, 0.0, 0.01, 0.08],
  [0.01, 0.01, 0.0, 0.0, 0.0],
  [0.0, 0.02, 0.03, 0.01, 0.0],
];

function computeRhs(y: number[], params: OdeSimulationParams): number[] {
  const T = y.slice(0, 5);
  const I = y.slice(5, 10);
  const V = y.slice(10, 15);
  const A = y[15];

  const dT = new Array<number>(5);
  const dI = new Array<number>(5);
  const dV = new Array<number>(5);

  const effectiveNeut = params.neutralization * (1 - params.escapeFactor) * 0.4;
  let totalV = 0;

  for (let i = 0; i < 5; i++) {
    const beta = 0.08 * params.affinityMult * BASE_TROPISM[i];
    const vPos = Math.max(0, V[i]);
    const tPos = Math.max(0, T[i]);
    const iPos = Math.max(0, I[i]);
    totalV += vPos;

    dT[i] = 0.02 * (1.0 - tPos) - beta * tPos * vPos;
    dI[i] = beta * tPos * vPos - 0.15 * iPos;

    let inflow = 0;
    let outflow = 0;
    for (let j = 0; j < 5; j++) {
      inflow += SPILLOVER[j][i] * Math.max(0, V[j]);
      outflow += SPILLOVER[i][j] * vPos;
    }

    dV[i] =
      2.2 * params.viabilityFactor * iPos -
      CLEARANCE[i] * vPos -
      effectiveNeut * A * vPos +
      params.spilloverMult * (inflow - outflow);
  }

  const dA =
    0.08 * (totalV / (1.0 + totalV)) * (1.0 - A) +
    0.02 * params.abTiter * (1.0 - A) -
    0.01 * A;

  return [...dT, ...dI, ...dV, dA];
}

export function solveCoupledOrganOde(
  params: OdeSimulationParams,
  horizonHours = 240,
  stepHours = 1.0,
): { series: OdeTimePoint[]; summary: OdeSummaryMetrics } {
  const y = [
    1, 1, 1, 1, 1,
    0, 0, 0, 0, 0,
    0.2, 0.02, 0.0, 0.0, 0.0,
    Math.min(1.0, 0.15 + params.abTiter * 0.5),
  ];

  const series: OdeTimePoint[] = [];
  const peaks: Record<OrganId, number> = { nasal: 0, lung: 0, gut: 0, cns: 0, liver: 0 };
  const aucs: Record<OrganId, number> = { nasal: 0, lung: 0, gut: 0, cns: 0, liver: 0 };
  const timeToPeakHours: Record<OrganId, number> = { nasal: 0, lung: 0, gut: 0, cns: 0, liver: 0 };

  const steps = Math.floor(horizonHours / stepHours);
  const recordEvery = 6;

  for (let s = 0; s <= steps; s++) {
    const hour = s * stepHours;
    for (let i = 0; i < 5; i++) {
      const id = ORGAN_IDS[i];
      const val = Math.max(0, y[10 + i]);
      if (val > peaks[id]) {
        peaks[id] = val;
        timeToPeakHours[id] = hour;
      }
      if (s > 0) aucs[id] += val * stepHours;
    }

    if (s % recordEvery === 0) {
      series.push({
        hour,
        nasal: Number(Math.max(0, y[10]).toFixed(3)),
        lung: Number(Math.max(0, y[11]).toFixed(3)),
        gut: Number(Math.max(0, y[12]).toFixed(3)),
        cns: Number(Math.max(0, y[13]).toFixed(3)),
        liver: Number(Math.max(0, y[14]).toFixed(3)),
        antibody: Number(Math.max(0, y[15]).toFixed(3)),
      });
    }

    if (s === steps) break;

    const k1 = computeRhs(y, params);
    const y2 = y.map((v, idx) => v + 0.5 * stepHours * k1[idx]);
    const k2 = computeRhs(y2, params);
    const y3 = y.map((v, idx) => v + 0.5 * stepHours * k2[idx]);
    const k3 = computeRhs(y3, params);
    const y4 = y.map((v, idx) => v + stepHours * k3[idx]);
    const k4 = computeRhs(y4, params);

    for (let idx = 0; idx < y.length; idx++) {
      y[idx] = Math.max(0, y[idx] + (stepHours / 6) * (k1[idx] + 2 * k2[idx] + 2 * k3[idx] + k4[idx]));
    }
  }

  return { series, summary: { peaks, aucs, timeToPeakHours } };
}
