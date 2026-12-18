export type OrganId = 'nasal' | 'lung' | 'gut' | 'cns' | 'liver';

export type PathogenMode = 'viral' | 'bacterial_amr';

export type RiskTier = 'THREAT' | 'UNCERTAIN' | 'DECOY';

export type LevelId =
  | 'level1'
  | 'level2'
  | 'level3'
  | 'level4'
  | 'level5'
  | 'level6'
  | 'level7';

export interface AnatomicalLayerState {
  id: LevelId;
  levelNumber: number;
  label: string;
  systemName: string;
  compartments: OrganId[];
  visible: boolean;
  opacity: number;
}

export interface MutationAnalysis {
  id: string;
  sequenceId: string;
  mutationCode: string;
  position: number;
  wtResidue: string;
  mutResidue: string;
  isSynonymous: boolean;
  escapeProbability: number;
  viabilityScore: number;
  compositeRisk: number;
  affinityShift: number;
  tier: RiskTier;
  uncertainty: number;
  primaryOrgan: OrganId;
  rationale: {
    fitnessComponent: number;
    accessibilityComponent: number;
    dissimilarityComponent: number;
    interfaceProximity: number;
  };
  provenance: string;
}

/**
 * Anatomy the API does not carry. Receptor expression and the tropism entry
 * index are deliberately absent: the backend measures those from HPA and
 * GTEx, and carrying placeholder numbers here is what let invented figures
 * reach the screen before.
 */
export interface OrganProfile {
  id: OrganId;
  name: string;
  compartmentLabel: string;
  primaryTissue: string;
  clinicalContextNote: string;
}

export interface OdeTimePoint {
  hour: number;
  nasal: number;
  lung: number;
  gut: number;
  cns: number;
  liver: number;
  antibody: number;
}

export interface OdeSummaryMetrics {
  peaks: Record<OrganId, number>;
  aucs: Record<OrganId, number>;
  timeToPeakHours: Record<OrganId, number>;
}

export interface OdeSimulationParams {
  affinityMult: number;
  neutralization: number;
  abTiter: number;
  spilloverMult: number;
  escapeFactor: number;
  viabilityFactor: number;
}

export interface ConservedVulnerability {
  rank: number;
  siteLabel: string;
  residueRange: string;
  conservationPreCutoff: number;
  meanEscapeProb: number;
  esm2FitnessPenalty: number;
  surfaceExposure: number;
  recommendedRole: string;
  pdbTarget: '6M0J' | '6VXX' | 'AMR';
}

export interface TemporalBenchmarkMetrics {
  modelName: string;
  auroc: number;
  prAuc: number;
  recallAt10: number;
  recallAt20: number;
  notes: string;
}

export interface FastaParseResult {
  valid: boolean;
  errorMessage?: string;
  sequences: Array<{
    header: string;
    sequence: string;
    length: number;
    alphabet: 'protein' | 'nucleotide';
    ambiguousFraction: number;
  }>;
  mutations: MutationAnalysis[];
  threatCount: number;
  uncertainCount: number;
  decoyCount: number;
}
