import type {
  AnatomicalLayerState,
  ConservedVulnerability,
  LevelId,
  MutationAnalysis,
  OrganProfile,
  TemporalBenchmarkMetrics,
} from '@/types/opas';

export const INITIAL_ANATOMICAL_LAYERS: AnatomicalLayerState[] = [
  { id: 'level1', levelNumber: 1, label: 'Skin Envelope', systemName: 'Integumentary Shell', compartments: [], visible: true, opacity: 15 },
  { id: 'level2', levelNumber: 2, label: 'Skeleton', systemName: 'Cranium, Spine & Ribcage', compartments: [], visible: true, opacity: 25 },
  { id: 'level3', levelNumber: 3, label: 'Muscular', systemName: 'Torso & Diaphragm', compartments: [], visible: false, opacity: 0 },
  { id: 'level4', levelNumber: 4, label: 'Respiratory', systemName: 'Nasal Cavity & Lungs', compartments: ['nasal', 'lung'], visible: true, opacity: 92 },
  { id: 'level5', levelNumber: 5, label: 'Digestive', systemName: 'Gut & Liver', compartments: ['gut', 'liver'], visible: true, opacity: 90 },
  { id: 'level6', levelNumber: 6, label: 'Nervous', systemName: 'CNS Brain & Spinal Nerves', compartments: ['cns'], visible: true, opacity: 88 },
  { id: 'level7', levelNumber: 7, label: 'Vascular', systemName: 'Heart & Spillover Network', compartments: ['nasal', 'lung', 'gut', 'cns', 'liver'], visible: true, opacity: 45 },
];

export const ORGAN_PROFILES: OrganProfile[] = [
  {
    id: 'nasal',
    name: 'Nasal Cavity',
    compartmentLabel: 'Compartment 01 / Upper Airway',
    primaryTissue: 'Nasopharyngeal & olfactory epithelium',
    receptors: { ACE2: 78, TMPRSS2: 84, FURIN: 72, NRP1: 81 },
    dataSource: 'HPA Consensus + GTEx v8',
    baselineTropism: 0.86,
    clinicalContextNote: 'High co-expression of ACE2, TMPRSS2, and NRP1 supports primary upper-airway entry and olfactory interface exposure.',
  },
  {
    id: 'lung',
    name: 'Lungs',
    compartmentLabel: 'Compartment 02 / Lower Respiratory',
    primaryTissue: 'Alveolar type II & bronchial epithelium',
    receptors: { ACE2: 64, TMPRSS2: 79, FURIN: 68, NRP1: 74 },
    dataSource: 'HPA Consensus + GTEx v8',
    baselineTropism: 0.78,
    clinicalContextNote: 'Strong TMPRSS2 priming favors cleavage-enhanced variants and drives systemic respiratory spillover.',
  },
  {
    id: 'gut',
    name: 'Gut',
    compartmentLabel: 'Compartment 03 / Gastrointestinal',
    primaryTissue: 'Small intestine & colon enterocytes',
    receptors: { ACE2: 92, TMPRSS2: 76, FURIN: 61, NRP1: 48 },
    dataSource: 'HPA Consensus + GTEx v8',
    baselineTropism: 0.62,
    clinicalContextNote: 'Highest baseline ACE2 transcript density across human tissues; provides biological entry context rather than standalone prognosis.',
  },
  {
    id: 'cns',
    name: 'CNS / Brain',
    compartmentLabel: 'Compartment 04 / Central Nervous',
    primaryTissue: 'Olfactory bulb, cortex & neurovascular endothelium',
    receptors: { ACE2: 18, TMPRSS2: 14, FURIN: 54, NRP1: 69 },
    dataSource: 'HPA Consensus + GTEx v8',
    baselineTropism: 0.29,
    clinicalContextNote: 'Low canonical ACE2 expression; NRP1 and hematogenous or olfactory coupling govern neuro-spillover sensitivity.',
  },
  {
    id: 'liver',
    name: 'Liver',
    compartmentLabel: 'Compartment 05 / Hepatobiliary',
    primaryTissue: 'Cholangiocytes & hepatocytes',
    receptors: { ACE2: 41, TMPRSS2: 52, FURIN: 83, NRP1: 58 },
    dataSource: 'HPA Consensus + GTEx v8',
    baselineTropism: 0.44,
    clinicalContextNote: 'High FURIN expression and hepatic portal clearance coupling make load sensitive to systemic spillover.',
  },
];

export const INITIAL_MUTATIONS: MutationAnalysis[] = [
  {
    id: 'mut-e484k',
    sequenceId: 'BLIND_SEQ_01_RBD',
    mutationCode: 'E484K',
    position: 484,
    wtResidue: 'E',
    mutResidue: 'K',
    isSynonymous: false,
    escapeProbability: 0.91,
    viabilityScore: 0.87,
    compositeRisk: 0.89,
    affinityShift: 1.35,
    tier: 'THREAT',
    uncertainty: 0.04,
    primaryOrgan: 'nasal',
    rationale: { fitnessComponent: 0.84, accessibilityComponent: 0.93, dissimilarityComponent: 0.88, interfaceProximity: 0.79 },
    provenance: 'Pre-cutoff ESM-2 + EVEscape priors (<= 2021-10-31)',
  },
  {
    id: 'mut-n501y',
    sequenceId: 'BLIND_SEQ_01_RBD',
    mutationCode: 'N501Y',
    position: 501,
    wtResidue: 'N',
    mutResidue: 'Y',
    isSynonymous: false,
    escapeProbability: 0.76,
    viabilityScore: 0.93,
    compositeRisk: 0.84,
    affinityShift: 1.65,
    tier: 'THREAT',
    uncertainty: 0.05,
    primaryOrgan: 'lung',
    rationale: { fitnessComponent: 0.92, accessibilityComponent: 0.81, dissimilarityComponent: 0.69, interfaceProximity: 0.96 },
    provenance: 'Pre-cutoff ESM-2 + 6M0J interface distance',
  },
  {
    id: 'mut-k417n',
    sequenceId: 'BLIND_SEQ_02_RBD',
    mutationCode: 'K417N',
    position: 417,
    wtResidue: 'K',
    mutResidue: 'N',
    isSynonymous: false,
    escapeProbability: 0.83,
    viabilityScore: 0.79,
    compositeRisk: 0.78,
    affinityShift: 1.12,
    tier: 'THREAT',
    uncertainty: 0.06,
    primaryOrgan: 'lung',
    rationale: { fitnessComponent: 0.76, accessibilityComponent: 0.85, dissimilarityComponent: 0.74, interfaceProximity: 0.88 },
    provenance: 'Pre-cutoff ESM-2 + EVEscape priors (<= 2021-10-31)',
  },
  {
    id: 'mut-q498r',
    sequenceId: 'BLIND_SEQ_03_BORDER',
    mutationCode: 'Q498R',
    position: 498,
    wtResidue: 'Q',
    mutResidue: 'R',
    isSynonymous: false,
    escapeProbability: 0.58,
    viabilityScore: 0.64,
    compositeRisk: 0.54,
    affinityShift: 1.18,
    tier: 'UNCERTAIN',
    uncertainty: 0.14,
    primaryOrgan: 'nasal',
    rationale: { fitnessComponent: 0.61, accessibilityComponent: 0.72, dissimilarityComponent: 0.52, interfaceProximity: 0.82 },
    provenance: 'Epistatic context uncertainty flagged',
  },
  {
    id: 'mut-a372a-decoy',
    sequenceId: 'BLIND_SEQ_04_DECOY',
    mutationCode: 'A372A (syn)',
    position: 372,
    wtResidue: 'A',
    mutResidue: 'A',
    isSynonymous: true,
    escapeProbability: 0.04,
    viabilityScore: 0.99,
    compositeRisk: 0.04,
    affinityShift: 1.0,
    tier: 'DECOY',
    uncertainty: 0.02,
    primaryOrgan: 'nasal',
    rationale: { fitnessComponent: 0.99, accessibilityComponent: 0.12, dissimilarityComponent: 0.0, interfaceProximity: 0.08 },
    provenance: 'Synonymous neutral control',
  },
  {
    id: 'mut-i402v-decoy',
    sequenceId: 'BLIND_SEQ_05_DECOY',
    mutationCode: 'I402V',
    position: 402,
    wtResidue: 'I',
    mutResidue: 'V',
    isSynonymous: false,
    escapeProbability: 0.11,
    viabilityScore: 0.91,
    compositeRisk: 0.12,
    affinityShift: 0.99,
    tier: 'DECOY',
    uncertainty: 0.03,
    primaryOrgan: 'nasal',
    rationale: { fitnessComponent: 0.91, accessibilityComponent: 0.19, dissimilarityComponent: 0.14, interfaceProximity: 0.11 },
    provenance: 'Buried hydrophobic conservative substitution',
  },
];

export const CONSERVED_VULNERABILITIES: ConservedVulnerability[] = [
  { rank: 1, siteLabel: 'RBD Core Disulfide Pocket', residueRange: 'C379-C432', conservationPreCutoff: 0.984, meanEscapeProb: 0.09, esm2FitnessPenalty: -6.4, surfaceExposure: 0.62, recommendedRole: 'Broadly neutralizing mAb Class 4 epitope', pdbTarget: '6M0J' },
  { rank: 2, siteLabel: 'S2 Stem-Helix Conserved Motif', residueRange: 'D1146-K1157', conservationPreCutoff: 0.991, meanEscapeProb: 0.07, esm2FitnessPenalty: -7.1, surfaceExposure: 0.74, recommendedRole: 'Pan-sarbecovirus fusion-inhibitor target', pdbTarget: '6VXX' },
  { rank: 3, siteLabel: 'N343 Glycan-Adjacent Ridge', residueRange: 'N343-R357', conservationPreCutoff: 0.962, meanEscapeProb: 0.14, esm2FitnessPenalty: -5.2, surfaceExposure: 0.78, recommendedRole: 'Dual-antibody cocktail anchor', pdbTarget: '6M0J' },
  { rank: 4, siteLabel: 'Fusion Peptide Cleavage Anchor', residueRange: 'S816-F833', conservationPreCutoff: 0.978, meanEscapeProb: 0.11, esm2FitnessPenalty: -6.8, surfaceExposure: 0.59, recommendedRole: 'Small-molecule / peptide entry blocker', pdbTarget: '6VXX' },
];

export const TEMPORAL_BENCHMARKS: TemporalBenchmarkMetrics[] = [
  { modelName: 'Random Mutation Baseline', auroc: 0.5, prAuc: 0.18, recallAt10: 0.1, recallAt20: 0.2, notes: 'Uniform uncalibrated baseline' },
  { modelName: 'Pre-Cutoff Conservation Only', auroc: 0.68, prAuc: 0.34, recallAt10: 0.27, recallAt20: 0.44, notes: 'Nextstrain <= 2021-10-31 Shannon entropy' },
  { modelName: 'OPaS (ESM-2 + Structural + Chem)', auroc: 0.87, prAuc: 0.62, recallAt10: 0.58, recallAt20: 0.79, notes: 'Calibrated <= 2021-10-31; evaluated on Omicron & DMS holdout' },
];

export const SAMPLE_BLIND_FASTA = `>BLIND_SEQ_01_ESCAPE_TROPISM_MIX
NITNLCPFGEVFNATRFASVYAWNRKRISNCVADYSVLYNSASFSTFKCYGVSPTKLNDLCFTNVYADSFVIRGDEVRQIAPGQTGKIADYNYKLPDDFTGCVIAWNSNNLDSKVGGNYNYLYRLFRKSNLKPFERDISTEIYQAGSTPCNGVKGFNCYFPLQSYGFQPTYGVGYQPYRVVVLSFELLHAPATVCGPKKSTNLVKNKCVNF
>BLIND_SEQ_02_CLASS1_ESCAPE
NITNLCPFGEVFNATRFASVYAWNRKRISNCVADYSVLYNSASFSTFKCYGVSPTKLNDLCFTNVYADSFVIRGDEVRQIAPGQTGNADYNYKLPDDFTGCVIAWNSNNLDSKVGGNYNYLYRLFRKSNLKPFERDISTEIYQAGSTPCNGVEGFNCYFPLQSYGFQPTNGVGYQPYRVVVLSFELLHAPATVCGPKKSTNLVKNKCVNF
>BLIND_SEQ_03_NEUTRAL_DECOY_CONSERVATIVE
NITNLCPFGEVFNATRFASVYAWNRKRISNCVADYSVLYNSASFSTFKCYGVSPTKLNDLCFTNVYADSFVIRGDEVRQVAPGQTGKIADYNYKLPDDFTGCVIAWNSNNLDSKVGGNYNYLYRLFRKSNLKPFERDISTEIYQAGSTPCNGVEGFNCYFPLQSYGFQPTNGVGYQPYRVVVLSFELLHAPATVCGPKKSTNLVKNKCVNF`;

export type AnatomyPreset = 'clinical_focus' | 'skin_surface' | 'full_peel' | 'neuro_respiratory';

export function getLayerPreset(
  preset: AnatomyPreset,
): Record<LevelId, { visible: boolean; opacity: number }> {
  if (preset === 'skin_surface') {
    const off = { visible: false, opacity: 0 };
    return {
      level1: { visible: true, opacity: 100 },
      level2: off,
      level3: off,
      level4: off,
      level5: off,
      level6: off,
      level7: off,
    };
  }
  if (preset === 'full_peel') {
    return {
      level1: { visible: true, opacity: 25 },
      level2: { visible: true, opacity: 45 },
      level3: { visible: true, opacity: 38 },
      level4: { visible: true, opacity: 95 },
      level5: { visible: true, opacity: 95 },
      level6: { visible: true, opacity: 95 },
      level7: { visible: true, opacity: 65 },
    };
  }
  if (preset === 'neuro_respiratory') {
    return {
      level1: { visible: true, opacity: 10 },
      level2: { visible: true, opacity: 20 },
      level3: { visible: false, opacity: 0 },
      level4: { visible: true, opacity: 100 },
      level5: { visible: false, opacity: 20 },
      level6: { visible: true, opacity: 100 },
      level7: { visible: true, opacity: 55 },
    };
  }
  return {
    level1: { visible: true, opacity: 15 },
    level2: { visible: true, opacity: 25 },
    level3: { visible: false, opacity: 0 },
    level4: { visible: true, opacity: 92 },
    level5: { visible: true, opacity: 90 },
    level6: { visible: true, opacity: 88 },
    level7: { visible: true, opacity: 45 },
  };
}
