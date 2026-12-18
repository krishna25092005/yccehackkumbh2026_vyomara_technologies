import type {
  AnatomicalLayerState,
  LevelId,
  OrganProfile,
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
    clinicalContextNote: 'High co-expression of ACE2, TMPRSS2, and NRP1 supports primary upper-airway entry and olfactory interface exposure.',
  },
  {
    id: 'lung',
    name: 'Lungs',
    compartmentLabel: 'Compartment 02 / Lower Respiratory',
    primaryTissue: 'Alveolar type II & bronchial epithelium',
    clinicalContextNote: 'Strong TMPRSS2 priming favors cleavage-enhanced variants and drives systemic respiratory spillover.',
  },
  {
    id: 'gut',
    name: 'Gut',
    compartmentLabel: 'Compartment 03 / Gastrointestinal',
    primaryTissue: 'Small intestine & colon enterocytes',
    clinicalContextNote: 'Highest baseline ACE2 transcript density across human tissues; provides biological entry context rather than standalone prognosis.',
  },
  {
    id: 'cns',
    name: 'CNS / Brain',
    compartmentLabel: 'Compartment 04 / Central Nervous',
    primaryTissue: 'Olfactory bulb, cortex & neurovascular endothelium',
    clinicalContextNote: 'Low canonical ACE2 expression; NRP1 and hematogenous or olfactory coupling govern neuro-spillover sensitivity.',
  },
  {
    id: 'liver',
    name: 'Liver',
    compartmentLabel: 'Compartment 05 / Hepatobiliary',
    primaryTissue: 'Cholangiocytes & hepatocytes',
    clinicalContextNote: 'High FURIN expression and hepatic portal clearance coupling make load sensitive to systemic spillover.',
  },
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
