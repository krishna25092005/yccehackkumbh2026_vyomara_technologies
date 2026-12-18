"""Reference sequence alignment, mutation calling, and synonymous decoy checking."""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache

from Bio import SeqIO
from Bio.Align import PairwiseAligner, substitution_matrices

from app.bio.fasta_parser import ParsedSequenceRecord, translate_cds_best_frame
from app.core.config import get_settings

STANDARD_AA = set("ACDEFGHIKLMNPQRSTVWY")


@dataclass
class CalledMutation:
    """Single amino acid or indel mutation called relative to reference."""

    site: int
    wt: str
    mut: str
    mutation: str
    mut_type: str  # "substitution" | "deletion" | "insertion" | "stop_gain"


@dataclass
class AlignmentResult:
    """Complete alignment and mutation calling result for one sequence."""

    record_id: str
    pathogen_match: str  # "sars_cov_2_spike" | "bacterial_amr" | "unmatched"
    reference_id: str
    identity_fraction: float
    coverage_fraction: float
    protein_sequence: str
    mutations: list[CalledMutation] = field(default_factory=list)
    synonymous_nt_changes: int = 0
    nonsynonymous_nt_changes: int = 0
    has_premature_stop: bool = False
    is_frameshift_or_truncated: bool = False
    viability_flags: list[str] = field(default_factory=list)


@lru_cache(maxsize=1)
def load_wuhan_spike_references() -> tuple[str, str]:
    """Load Wuhan-Hu-1 Spike CDS nucleotide and 1273-aa protein sequences."""
    settings = get_settings()
    cds_rec = next(SeqIO.parse(str(settings.DATA_CURATED_DIR / "wuhan_hu1_spike_cds.fasta"), "fasta"))
    prot_rec = next(SeqIO.parse(str(settings.DATA_CURATED_DIR / "wuhan_hu1_spike_protein.fasta"), "fasta"))
    return str(cds_rec.seq).upper(), str(prot_rec.seq).upper()


#: Biopython 1.89 renamed the target/query gap-score attributes of
#: ``PairwiseAligner`` to deletion/insertion. Setting an unknown attribute on an
#: aligner raises AttributeError rather than being ignored, so map the names and
#: keep working on both generations of the library.
_TARGET_END_GAP_ATTRS: tuple[tuple[str, str], ...] = (
    ("end_deletion_score", "target_end_gap_score"),
    ("open_left_deletion_score", "target_left_open_gap_score"),
    ("extend_left_deletion_score", "target_left_extend_gap_score"),
    ("open_right_deletion_score", "target_right_open_gap_score"),
    ("extend_right_deletion_score", "target_right_extend_gap_score"),
)


def _free_target_end_gaps(aligner: PairwiseAligner) -> None:
    """Make end gaps on the target (reference) free, across Biopython versions."""
    available = dir(type(aligner))
    for modern, legacy in _TARGET_END_GAP_ATTRS:
        name = modern if modern in available else legacy if legacy in available else None
        if name is not None:
            setattr(aligner, name, 0.0)


@lru_cache(maxsize=1)
def _protein_aligner() -> PairwiseAligner:
    aligner = PairwiseAligner()
    aligner.mode = "global"
    aligner.substitution_matrix = substitution_matrices.load("BLOSUM62")
    aligner.open_gap_score = -10.0
    aligner.extend_gap_score = -0.5
    return aligner


@lru_cache(maxsize=1)
def _dna_aligner() -> PairwiseAligner:
    aligner = PairwiseAligner()
    aligner.mode = "local"
    aligner.match_score = 2.0
    aligner.mismatch_score = -3.0
    aligner.open_gap_score = -5.0
    aligner.extend_gap_score = -2.0
    return aligner


def _extract_spike_cds_from_nucleotide(nt_seq: str, ref_cds: str) -> tuple[str, bool]:
    """Extract Spike region from either full SARS-CoV-2 genome or Spike CDS/amplicon."""
    if len(nt_seq) > 10000:
        # Full or partial viral genome: locate Spike CDS via local DNA alignment
        aligner = _dna_aligner()
        # Use anchor seed from start and end of Spike CDS for fast genome localization
        aln = aligner.align(nt_seq, ref_cds[:300])[0]
        start_idx = int(aln.aligned[0][0][0])
        end_aln = aligner.align(nt_seq[start_idx : start_idx + 4200], ref_cds[-300:])
        if len(end_aln) > 0:
            end_offset = int(end_aln[0].aligned[0][-1][1])
            return nt_seq[start_idx : start_idx + end_offset], True
        return nt_seq[start_idx : start_idx + len(ref_cds)], True
    return nt_seq, False


def _count_synonymous_changes(query_cds: str, ref_cds: str) -> tuple[int, int]:
    """Count synonymous vs nonsynonymous codon differences for same-length or aligned CDS."""
    from Bio.Seq import Seq

    # Quick codon comparison when lengths match cleanly
    min_codons = min(len(query_cds), len(ref_cds)) // 3
    syn = 0
    nonsyn = 0
    if len(query_cds) == len(ref_cds):
        for idx in range(0, min_codons * 3, 3):
            q_cod = query_cds[idx : idx + 3]
            r_cod = ref_cds[idx : idx + 3]
            if q_cod != r_cod and "N" not in q_cod:
                q_aa = str(Seq(q_cod).translate())
                r_aa = str(Seq(r_cod).translate())
                if q_aa == r_aa:
                    syn += 1
                else:
                    nonsyn += 1
    return syn, nonsyn


def call_protein_mutations(query_prot: str, ref_prot: str) -> tuple[list[CalledMutation], float, float]:
    """Align query protein against reference protein and extract exact mutations."""
    aligner = _protein_aligner()
    # Clean stop symbols at end
    q_clean = query_prot.rstrip("*")
    if not q_clean:
        return [], 0.0, 0.0

    # Handle RBD fragment (~190-250 aa) cleanly via semi-global alignment
    is_fragment = len(q_clean) < len(ref_prot) * 0.65
    if is_fragment:
        frag_aligner = PairwiseAligner()
        frag_aligner.mode = "global"
        frag_aligner.substitution_matrix = substitution_matrices.load("BLOSUM62")
        frag_aligner.open_gap_score = -10.0
        frag_aligner.extend_gap_score = -0.5
        # Free end gaps on target (reference) so fragment aligns into its exact domain (e.g., RBD 319-541)
        _free_target_end_gaps(frag_aligner)
        aln = frag_aligner.align(ref_prot, q_clean)[0]
    else:
        aln = aligner.align(ref_prot, q_clean)[0]

    ref_blocks, q_blocks = aln.aligned
    mutations: list[CalledMutation] = []
    matches = 0
    aligned_ref_positions = 0

    prev_ref_end = ref_blocks[0][0] if is_fragment and len(ref_blocks) > 0 else 0
    prev_q_end = 0

    for (r_start, r_end), (q_start, q_end) in zip(ref_blocks, q_blocks):
        # Gap in query (deletion relative to reference)
        if r_start > prev_ref_end and q_start == prev_q_end:
            for pos in range(prev_ref_end, r_start):
                wt = ref_prot[pos]
                mutations.append(
                    CalledMutation(
                        site=pos + 1,
                        wt=wt,
                        mut="-",
                        mutation=f"{wt}{pos + 1}del",
                        mut_type="deletion",
                    )
                )
        # Gap in reference (insertion in query)
        elif q_start > prev_q_end and r_start == prev_ref_end:
            ins_seq = q_clean[prev_q_end:q_start]
            site = prev_ref_end + 1
            wt = ref_prot[prev_ref_end] if prev_ref_end < len(ref_prot) else "-"
            mutations.append(
                CalledMutation(
                    site=site,
                    wt=wt,
                    mut=ins_seq,
                    mutation=f"ins{site}{ins_seq}",
                    mut_type="insertion",
                )
            )
        # Unaligned mismatch block on both sides
        elif r_start > prev_ref_end and q_start > prev_q_end:
            span = min(r_start - prev_ref_end, q_start - prev_q_end)
            for k in range(span):
                wt = ref_prot[prev_ref_end + k]
                mt = q_clean[prev_q_end + k]
                if wt != mt:
                    mtype = "stop_gain" if mt == "*" else "substitution"
                    mutations.append(
                        CalledMutation(
                            site=prev_ref_end + k + 1,
                            wt=wt,
                            mut=mt,
                            mutation=f"{wt}{prev_ref_end + k + 1}{mt}",
                            mut_type=mtype,
                        )
                    )

        # Aligned residue block
        for k in range(r_end - r_start):
            wt = ref_prot[r_start + k]
            mt = q_clean[q_start + k]
            aligned_ref_positions += 1
            if wt == mt:
                matches += 1
            else:
                mtype = "stop_gain" if mt == "*" else "substitution"
                mutations.append(
                    CalledMutation(
                        site=r_start + k + 1,
                        wt=wt,
                        mut=mt,
                        mutation=f"{wt}{r_start + k + 1}{mt}",
                        mut_type=mtype,
                    )
                )

        prev_ref_end = r_end
        prev_q_end = q_end

    if not is_fragment and prev_ref_end < len(ref_prot):
        for pos in range(prev_ref_end, len(ref_prot)):
            wt = ref_prot[pos]
            mutations.append(
                CalledMutation(
                    site=pos + 1,
                    wt=wt,
                    mut="-",
                    mutation=f"{wt}{pos + 1}del",
                    mut_type="deletion",
                )
            )

    identity = round(matches / max(aligned_ref_positions, 1), 4)
    coverage = round(aligned_ref_positions / len(ref_prot), 4)
    return mutations, identity, coverage


def align_spike_record(rec: ParsedSequenceRecord) -> AlignmentResult:
    """Align a parsed FASTA record against Wuhan-Hu-1 Spike reference."""
    ref_cds, ref_prot = load_wuhan_spike_references()
    viability_flags: list[str] = []
    syn_count = 0
    nonsyn_count = 0
    has_premature_stop = False

    if rec.seq_type == "nucleotide":
        extracted_cds, from_genome = _extract_spike_cds_from_nucleotide(rec.clean_sequence, ref_cds)
        if from_genome:
            viability_flags.append("Extracted Spike ORF from genomic nucleotide FASTA")
        prot_seq, frame, internal_stops = translate_cds_best_frame(extracted_cds)
        if frame != 0:
            viability_flags.append(f"Translated in reading frame +{frame}")
        if internal_stops > 0:
            has_premature_stop = True
            viability_flags.append(f"Contains {internal_stops} premature internal stop codon(s) (non-viable)")
        syn_count, nonsyn_count = _count_synonymous_changes(extracted_cds, ref_cds)
    else:
        prot_seq = rec.clean_sequence.rstrip("*")
        if "*" in prot_seq:
            has_premature_stop = True
            viability_flags.append("Contains premature internal stop codon '*' (non-viable)")

    mutations, identity, coverage = call_protein_mutations(prot_seq, ref_prot)
    is_truncated = coverage < 0.14 or (0.35 < coverage < 0.80)
    if any(m.mut_type == "stop_gain" for m in mutations):
        has_premature_stop = True
    if len(prot_seq) < len(ref_prot) * 0.85 and len(prot_seq) > 300:
        is_truncated = True
        viability_flags.append(f"Severe Spike truncation ({len(prot_seq)}/{len(ref_prot)} aa)")
    if syn_count > 0 and len(mutations) == 0:
        viability_flags.append(f"Synonymous-only nucleotide variants ({syn_count} silent codon changes)")

    pathogen_match = "sars_cov_2_spike" if identity >= 0.70 else "unmatched"
    return AlignmentResult(
        record_id=rec.record_id,
        pathogen_match=pathogen_match,
        reference_id="YP_009724390.1 (Wuhan-Hu-1 Spike)",
        identity_fraction=identity,
        coverage_fraction=coverage,
        protein_sequence=prot_seq,
        mutations=mutations,
        synonymous_nt_changes=syn_count,
        nonsynonymous_nt_changes=nonsyn_count,
        has_premature_stop=has_premature_stop,
        is_frameshift_or_truncated=is_truncated,
        viability_flags=viability_flags,
    )


VIRAL_PANEL_REFS: dict[str, str] = {
    "influenza": "YP_009118626.1 (Influenza A H1N1 Hemagglutinin HA)",
    "nipah": "NP_112027.1 (Nipah virus Attachment Glycoprotein G)",
    "lassa": "NP_694870.1 (Lassa virus Glycoprotein Precursor GPC)",
}


@lru_cache(maxsize=1)
def load_viral_panel_references() -> list[dict[str, object]]:
    """Load curated NCBI RefSeq protein/CDS references for Influenza, Nipah, and Lassa."""
    ref_dir = get_settings().DATA_CURATED_DIR / "viral_references"
    if not ref_dir.exists():
        return []
    refs: list[dict[str, object]] = []
    for pathogen, label in VIRAL_PANEL_REFS.items():
        prot_path = ref_dir / f"{pathogen}_protein.fasta"
        cds_path = ref_dir / f"{pathogen}_cds.fasta"
        if not prot_path.exists() or not cds_path.exists():
            continue
        prot_seq = str(next(SeqIO.parse(str(prot_path), "fasta")).seq).rstrip("*").upper()
        cds_seq = str(next(SeqIO.parse(str(cds_path), "fasta")).seq).upper()
        kmers = {prot_seq[i : i + 5] for i in range(max(len(prot_seq) - 4, 0))}
        refs.append(
            {
                "pathogen": pathogen,
                "reference_id": label,
                "protein": prot_seq,
                "cds": cds_seq,
                "kmers5": kmers,
            }
        )
    return refs


def align_viral_panel_record(rec: ParsedSequenceRecord) -> AlignmentResult | None:
    """Align a FASTA record against Influenza HA, Nipah G, or Lassa GPC RefSeq references."""
    refs = load_viral_panel_references()
    if not refs:
        return None

    viability_flags: list[str] = []
    syn_count = 0
    nonsyn_count = 0
    has_premature_stop = False

    if rec.seq_type == "nucleotide":
        prot_seq, frame, internal_stops = translate_cds_best_frame(rec.clean_sequence)
        if frame != 0:
            viability_flags.append(f"Translated in reading frame +{frame}")
        if internal_stops > 0:
            has_premature_stop = True
            viability_flags.append(f"Contains {internal_stops} premature internal stop codon(s) (non-viable)")
    else:
        prot_seq = rec.clean_sequence.rstrip("*")
        if "*" in prot_seq:
            has_premature_stop = True
            viability_flags.append("Contains premature internal stop codon '*' (non-viable)")

    if len(prot_seq) < 30:
        return None

    q_kmers = {prot_seq[i : i + 5] for i in range(max(len(prot_seq) - 4, 0))}
    if not q_kmers:
        return None

    best_ref: dict[str, object] | None = None
    best_ident = -1.0
    best_cov = 0.0
    best_muts: list[CalledMutation] = []

    for ref in refs:
        if not (q_kmers & ref["kmers5"]):  # type: ignore[operator]
            continue
        muts, ident, cov = call_protein_mutations(prot_seq, str(ref["protein"]))
        if ident > best_ident:
            best_ident = ident
            best_cov = cov
            best_muts = muts
            best_ref = ref

    if best_ref is None or best_ident < 0.70 or best_cov < 0.25:
        return None

    if rec.seq_type == "nucleotide":
        syn_count, nonsyn_count = _count_synonymous_changes(rec.clean_sequence, str(best_ref["cds"]))

    ref_len = len(str(best_ref["protein"]))
    is_truncated = (0.35 < best_cov < 0.80) or (len(prot_seq) < ref_len * 0.85 and len(prot_seq) > 150)
    if any(m.mut_type == "stop_gain" for m in best_muts):
        has_premature_stop = True
    if is_truncated:
        viability_flags.append(f"Severe sequence truncation ({len(prot_seq)}/{ref_len} aa)")
    if syn_count > 0 and len(best_muts) == 0:
        viability_flags.append(f"Synonymous-only nucleotide variants ({syn_count} silent codon changes)")

    return AlignmentResult(
        record_id=rec.record_id,
        pathogen_match=str(best_ref["pathogen"]),
        reference_id=str(best_ref["reference_id"]),
        identity_fraction=best_ident,
        coverage_fraction=best_cov,
        protein_sequence=prot_seq,
        mutations=best_muts,
        synonymous_nt_changes=syn_count,
        nonsynonymous_nt_changes=nonsyn_count,
        has_premature_stop=has_premature_stop,
        is_frameshift_or_truncated=is_truncated,
        viability_flags=viability_flags,
    )
