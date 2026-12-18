#!/usr/bin/env python3
"""Precompute ESM-2 650M site-saturation masked marginal scores on FREE Google Colab T4 GPU.

Usage in Google Colab (Runtime -> Change runtime type -> T4 GPU):
    !pip install -q fair-esm biopython pandas torch
    !python colab_precompute_esm2.py
Then download `esm2_650m_rbd_scores.csv` and place it in `data/processed/`.
"""

from __future__ import annotations

import argparse
import urllib.request
from pathlib import Path

import pandas as pd
import torch
import esm


AA_ALPHABET = list("ACDEFGHIKLMNPQRSTVWY")
UNIPROT_P0DTC2_URL = "https://rest.uniprot.org/uniprotkb/P0DTC2.fasta"


def load_spike_sequence(fasta_path: Path | None = None) -> str:
    if fasta_path and fasta_path.exists():
        raw = fasta_path.read_text(encoding="utf-8")
    else:
        with urllib.request.urlopen(UNIPROT_P0DTC2_URL, timeout=30) as resp:
            raw = resp.read().decode("utf-8")
    lines = [line.strip() for line in raw.splitlines() if line.strip() and not line.startswith(">")]
    return "".join(lines)


def compute_masked_marginals(
    seq: str,
    start_pos: int = 331,
    model_name: str = "esm2_t33_650M_UR50D",
) -> pd.DataFrame:
    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"Loading {model_name} on {device}...")
    loader = getattr(esm.pretrained, model_name)
    model, alphabet = loader()
    model = model.eval().to(device)
    batch_converter = alphabet.get_batch_converter()

    mask_idx = alphabet.mask_idx
    _, _, tokens = batch_converter([("rbd", seq)])
    tokens = tokens.to(device)

    rows: list[dict[str, object]] = []
    with torch.no_grad():
        for offset, wt_aa in enumerate(seq):
            pos = start_pos + offset
            masked = tokens.clone()
            seq_idx = offset + 1  # +1 for BOS token
            masked[0, seq_idx] = mask_idx
            logits = model(masked)["logits"][0, seq_idx]
            log_probs = torch.log_softmax(logits, dim=-1)

            wt_tok = alphabet.get_idx(wt_aa)
            wt_lp = float(log_probs[wt_tok].item())

            for mut_aa in AA_ALPHABET:
                mut_tok = alphabet.get_idx(mut_aa)
                mut_lp = float(log_probs[mut_tok].item())
                rows.append(
                    {
                        "position": pos,
                        "wt_aa": wt_aa,
                        "mut_aa": mut_aa,
                        "mutation": f"{wt_aa}{pos}{mut_aa}",
                        "delta_log_prob": round(mut_lp - wt_lp, 5),
                        "is_synonymous": wt_aa == mut_aa,
                        "model": model_name,
                    }
                )
    return pd.DataFrame(rows)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--fasta", type=Path, default=None, help="Optional local P0DTC2_spike.fasta")
    parser.add_argument("--start-pos", type=int, default=331, help="1-indexed start residue (RBD=331)")
    parser.add_argument("--end-pos", type=int, default=531, help="1-indexed end residue (RBD=531)")
    parser.add_argument("--model", default="esm2_t33_650M_UR50D")
    parser.add_argument("--out", default="esm2_650m_rbd_scores.csv")
    args = parser.parse_args()

    full_spike = load_spike_sequence(args.fasta)
    region_seq = full_spike[args.start_pos - 1 : args.end_pos]
    df = compute_masked_marginals(region_seq, start_pos=args.start_pos, model_name=args.model)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out_path, index=False)
    print(f"Saved {len(df)} masked-marginal mutation scores to {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
