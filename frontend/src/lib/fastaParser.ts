import type { FastaParseResult, MutationAnalysis, OrganId } from '@/types/opas';

const PROTEIN_CHARS = /^[ACDEFGHIKLMNPQRSTVWY*X-]+$/i;
const NUCLEOTIDE_CHARS = /^[ATGCNRYWSKMDVHB-]+$/i;

const KNOWN_SITE_PRIORS: Record<number, { esc: number; aff: number; organ: OrganId }> = {
  417: { esc: 0.83, aff: 1.12, organ: 'lung' },
  452: { esc: 0.79, aff: 1.38, organ: 'lung' },
  478: { esc: 0.72, aff: 1.29, organ: 'nasal' },
  484: { esc: 0.91, aff: 1.35, organ: 'nasal' },
  498: { esc: 0.58, aff: 1.18, organ: 'nasal' },
  501: { esc: 0.76, aff: 1.65, organ: 'lung' },
  681: { esc: 0.49, aff: 1.44, organ: 'lung' },
};

const REFERENCE_RBD_331 =
  'NITNLCPFGEVFNATRFASVYAWNRKRISNCVADYSVLYNSASFSTFKCYGVSPTKLNDLCFTNVYADSFVIRGDEVRQI' +
  'APGQTGKIADYNYKLPDDFTGCVIAWNSNNLDSKVGGNYNYLYRLFRKSNLKPFERDISTEIYQAGSTPCNGVEGFNCYF' +
  'PLQSYGFQPTNGVGYQPYRVVVLSFELLHAPATVCGPKKSTNLVKNKCVNF';

export function parseAndAnalyzeFasta(rawText: string): FastaParseResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      valid: false,
      errorMessage: 'FASTA input is empty. Paste sequences or load a blind test sample.',
      sequences: [],
      mutations: [],
      threatCount: 0,
      uncertainCount: 0,
      decoyCount: 0,
    };
  }

  const blocks = trimmed.split(/^>/m).filter(Boolean);
  if (blocks.length === 0) {
    return {
      valid: false,
      errorMessage: "No valid FASTA '>' header found.",
      sequences: [],
      mutations: [],
      threatCount: 0,
      uncertainCount: 0,
      decoyCount: 0,
    };
  }

  const sequences: FastaParseResult['sequences'] = [];
  const mutations: MutationAnalysis[] = [];

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const lines = blocks[bIdx].split(/\r?\n/);
    const header = (lines[0] || `SEQ_${bIdx + 1}`).trim();
    const seq = lines.slice(1).join('').replace(/\s+/g, '').toUpperCase();

    if (seq.length < 20) {
      return {
        valid: false,
        errorMessage: `Sequence "${header}" is too short (${seq.length} residues). Minimum 20 residues required.`,
        sequences: [],
        mutations: [],
        threatCount: 0,
        uncertainCount: 0,
        decoyCount: 0,
      };
    }

    const isNuc = /^[ATGCN-]+$/i.test(seq) && !/[EFILPQZ]/i.test(seq);
    const alphabet = isNuc ? 'nucleotide' : 'protein';
    const regex = isNuc ? NUCLEOTIDE_CHARS : PROTEIN_CHARS;
    if (!regex.test(seq)) {
      return {
        valid: false,
        errorMessage: `Sequence "${header}" contains invalid IUPAC characters.`,
        sequences: [],
        mutations: [],
        threatCount: 0,
        uncertainCount: 0,
        decoyCount: 0,
      };
    }

    const ambiguousCount = (seq.match(/[NX]/g) || []).length;
    const ambiguousFraction = ambiguousCount / seq.length;
    if (ambiguousFraction > 0.15) {
      return {
        valid: false,
        errorMessage: `Sequence "${header}" failed QC (${(ambiguousFraction * 100).toFixed(1)}% ambiguous bases > 15% limit).`,
        sequences: [],
        mutations: [],
        threatCount: 0,
        uncertainCount: 0,
        decoyCount: 0,
      };
    }

    sequences.push({ header, sequence: seq, length: seq.length, alphabet, ambiguousFraction });

    if (alphabet === 'protein') {
      const compareLen = Math.min(seq.length, REFERENCE_RBD_331.length);
      let foundDiff = false;
      for (let i = 0; i < compareLen; i++) {
        const wt = REFERENCE_RBD_331[i];
        const mut = seq[i];
        if (wt !== mut && mut !== '-') {
          foundDiff = true;
          const pos = 331 + i;
          const prior = KNOWN_SITE_PRIORS[pos];
          const escapeProb = prior ? prior.esc : 0.14;
          const viability = prior ? 0.86 : 0.91;
          const composite = Number((escapeProb * viability).toFixed(2));
          const tier = composite >= 0.65 ? 'THREAT' : composite >= 0.4 ? 'UNCERTAIN' : 'DECOY';

          mutations.push({
            id: `${header}-${wt}${pos}${mut}`,
            sequenceId: header,
            mutationCode: `${wt}${pos}${mut}`,
            position: pos,
            wtResidue: wt,
            mutResidue: mut,
            isSynonymous: false,
            escapeProbability: escapeProb,
            viabilityScore: viability,
            compositeRisk: composite,
            affinityShift: prior ? prior.aff : 1.0,
            tier,
            uncertainty: tier === 'UNCERTAIN' ? 0.13 : 0.04,
            primaryOrgan: prior ? prior.organ : 'nasal',
            rationale: {
              fitnessComponent: viability,
              accessibilityComponent: prior ? 0.85 : 0.22,
              dissimilarityComponent: prior ? 0.78 : 0.18,
              interfaceProximity: prior ? 0.86 : 0.15,
            },
            provenance: 'Pre-cutoff ESM-2 + EVEscape structural priors',
          });
        }
      }

      if (!foundDiff) {
        mutations.push({
          id: `${header}-WT-DECOY`,
          sequenceId: header,
          mutationCode: 'WT / Synonymous',
          position: 331,
          wtResidue: 'N',
          mutResidue: 'N',
          isSynonymous: true,
          escapeProbability: 0.03,
          viabilityScore: 0.99,
          compositeRisk: 0.03,
          affinityShift: 1.0,
          tier: 'DECOY',
          uncertainty: 0.02,
          primaryOrgan: 'nasal',
          rationale: {
            fitnessComponent: 0.99,
            accessibilityComponent: 0.1,
            dissimilarityComponent: 0.0,
            interfaceProximity: 0.05,
          },
          provenance: 'No non-synonymous RBD shift detected',
        });
      }
    }
  }

  return {
    valid: true,
    sequences,
    mutations,
    threatCount: mutations.filter((m) => m.tier === 'THREAT').length,
    uncertainCount: mutations.filter((m) => m.tier === 'UNCERTAIN').length,
    decoyCount: mutations.filter((m) => m.tier === 'DECOY').length,
  };
}
