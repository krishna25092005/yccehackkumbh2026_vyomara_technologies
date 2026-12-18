"""FASTA parsing, validation, nucleotide/protein detection, and ORF translation."""

from __future__ import annotations

import hashlib
import io
from dataclasses import dataclass, field
from typing import Literal

from Bio import SeqIO
from Bio.Seq import Seq

DNA_ALPHABET = set("ATGCNRYKMSWBDHV-")
PROTEIN_ALPHABET = set("ACDEFGHIKLMNPQRSTVWYBZX*-")


@dataclass
class ParsedSequenceRecord:
    """Validated FASTA sequence record with quality metrics."""

    record_id: str
    description: str
    raw_sequence: str
    clean_sequence: str
    seq_type: Literal["nucleotide", "protein"]
    length: int
    ambiguous_fraction: float
    gc_content: float | None
    sha256: str
    warnings: list[str] = field(default_factory=list)
    is_valid: bool = True


def detect_sequence_type(seq: str) -> Literal["nucleotide", "protein"]:
    """Determine whether a cleaned sequence string is nucleotide or amino acid."""
    letters = [c for c in seq.upper() if c.isalpha()]
    if not letters:
        return "nucleotide"
    nuc_chars = set("ATGCNU")
    nuc_ratio = sum(1 for c in letters if c in nuc_chars) / len(letters)
    # RNA U -> T normalization happens downstream; if >= 85% ATGCNU, treat as nucleotide
    if nuc_ratio >= 0.85:
        return "nucleotide"
    return "protein"


def parse_fasta_content(content: str | bytes, max_records: int = 500) -> list[ParsedSequenceRecord]:
    """Parse and validate FASTA records from text or bytes."""
    if isinstance(content, bytes):
        text = content.decode("utf-8", errors="replace")
    else:
        text = content

    stripped = text.strip()
    if not stripped:
        raise ValueError("Uploaded FASTA content is empty.")
    if not stripped.startswith(">"):
        raise ValueError("Invalid FASTA format: must begin with '>' header line.")

    records: list[ParsedSequenceRecord] = []
    handle = io.StringIO(stripped)
    for idx, rec in enumerate(SeqIO.parse(handle, "fasta")):
        if idx >= max_records:
            break
        raw_seq = str(rec.seq).strip().upper().replace("U", "T")
        clean_seq = raw_seq.replace("-", "").replace(" ", "")
        seq_type = detect_sequence_type(clean_seq)
        warnings: list[str] = []
        is_valid = True

        if len(clean_seq) == 0:
            is_valid = False
            warnings.append("Empty sequence body.")

        if seq_type == "nucleotide":
            invalid_chars = sorted(set(clean_seq) - DNA_ALPHABET)
            ambig = sum(1 for c in clean_seq if c not in set("ATGC"))
            gc = (
                round((clean_seq.count("G") + clean_seq.count("C")) / max(len(clean_seq), 1), 4)
                if clean_seq
                else 0.0
            )
        else:
            invalid_chars = sorted(set(clean_seq) - PROTEIN_ALPHABET)
            ambig = sum(1 for c in clean_seq if c in set("XBZ"))
            gc = None

        if invalid_chars:
            is_valid = False
            warnings.append(f"Unexpected characters detected: {','.join(invalid_chars[:10])}")

        ambig_frac = round(ambig / max(len(clean_seq), 1), 4)
        if ambig_frac > 0.15:
            warnings.append(f"High ambiguous character ratio ({ambig_frac:.1%}).")

        sha256 = hashlib.sha256(clean_seq.encode("utf-8")).hexdigest()
        records.append(
            ParsedSequenceRecord(
                record_id=rec.id or f"seq_{idx + 1}",
                description=rec.description,
                raw_sequence=raw_seq,
                clean_sequence=clean_seq,
                seq_type=seq_type,
                length=len(clean_seq),
                ambiguous_fraction=ambig_frac,
                gc_content=gc,
                sha256=sha256,
                warnings=warnings,
                is_valid=is_valid,
            )
        )

    if not records:
        raise ValueError("No valid FASTA records could be parsed from input.")
    return records


def translate_cds_best_frame(nt_seq: str) -> tuple[str, int, int]:
    """Translate a nucleotide sequence, selecting the frame with fewest internal stop codons."""
    best_prot = ""
    best_stops = 10**9
    best_frame = 0
    for frame in range(3):
        sub = nt_seq[frame:]
        trim = len(sub) - (len(sub) % 3)
        if trim < 3:
            continue
        prot = str(Seq(sub[:trim]).translate(to_stop=False))
        internal_stops = prot[:-1].count("*") if len(prot) > 1 else prot.count("*")
        if internal_stops < best_stops:
            best_stops = internal_stops
            best_prot = prot.rstrip("*")
            best_frame = frame
    return best_prot, best_frame, best_stops
