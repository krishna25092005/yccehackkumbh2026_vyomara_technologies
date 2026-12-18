"""ESM2 protein language model feature & masked-marginal LLR extractor (GPU accelerated)."""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

os.environ.setdefault("USE_TF", "0")
os.environ.setdefault("USE_TORCH", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

import numpy as np
import torch
from transformers import AutoTokenizer, EsmForMaskedLM

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger("app.ml.esm2_extractor")

AA_ORDER = "ACDEFGHIKLMNPQRSTVWY"


class ESM2FeatureExtractor:
    """Lazy-loaded ESM2 model for masked-marginal mutation scoring and embeddings."""

    def __init__(self, model_name: str | None = None, use_gpu: bool | None = None) -> None:
        settings = get_settings()
        self.model_name = model_name or settings.ESM2_MODEL_NAME
        want_gpu = settings.USE_GPU if use_gpu is None else use_gpu
        self.device = torch.device("cuda" if want_gpu and torch.cuda.is_available() else "cpu")
        self._tokenizer = None
        self._model = None

    def _ensure_loaded(self) -> None:
        if self._model is not None:
            return
        logger.info("Loading %s on %s", self.model_name, self.device)
        self._tokenizer = AutoTokenizer.from_pretrained(self.model_name)
        dtype = torch.float16 if self.device.type == "cuda" else torch.float32
        self._model = EsmForMaskedLM.from_pretrained(self.model_name, torch_dtype=dtype).to(self.device)
        self._model.eval()

    @torch.inference_mode()
    def extract_protein_site_features(
        self,
        sequence: str,
        batch_size: int = 32,
    ) -> dict[str, np.ndarray]:
        """Compute per-site ESM2 hidden embeddings and masked-marginal LLR matrix (L x 20).

        Handles proteins longer than 1022 aa (such as 1273-aa SARS-CoV-2 Spike) via
        overlapping context windows so every residue has full local + domain context.
        """
        self._ensure_loaded()
        assert self._tokenizer is not None and self._model is not None

        seq = sequence.strip().upper().replace("*", "")
        L = len(seq)
        hidden_dim = int(self._model.config.hidden_size)
        aa_token_ids = [self._tokenizer.convert_tokens_to_ids(aa) for aa in AA_ORDER]
        mask_id = int(self._tokenizer.mask_token_id)

        # Define overlapping windows <= 900 aa so every residue lies well inside context
        if L <= 900:
            windows = [(0, L, 0, L)]
        else:
            split = L // 2
            windows = [
                (0, min(L, split + 200), 0, split),
                (max(0, split - 200), L, split, L),
            ]

        site_embeddings = np.zeros((L, hidden_dim), dtype=np.float32)
        llr_matrix = np.zeros((L, len(AA_ORDER)), dtype=np.float32)
        site_entropy = np.zeros(L, dtype=np.float32)
        wt_probs = np.zeros(L, dtype=np.float32)

        for w_start, w_end, assign_start, assign_end in windows:
            subseq = seq[w_start:w_end]
            enc = self._tokenizer(subseq, return_tensors="pt", add_special_tokens=True)
            input_ids = enc["input_ids"].to(self.device)
            attn_mask = enc["attention_mask"].to(self.device)

            # 1. Unmasked contextual embeddings
            out = self._model(input_ids=input_ids, attention_mask=attn_mask, output_hidden_states=True)
            last_hidden = out.hidden_states[-1][0, 1 : 1 + len(subseq)].float().cpu().numpy()
            local_lo = assign_start - w_start
            local_hi = assign_end - w_start
            site_embeddings[assign_start:assign_end] = last_hidden[local_lo:local_hi]

            # 2. Batched masked-marginal scoring for positions assigned to this window
            positions = list(range(assign_start, assign_end))
            for b_start in range(0, len(positions), batch_size):
                batch_pos = positions[b_start : b_start + batch_size]
                B = len(batch_pos)
                masked_ids = input_ids.repeat(B, 1)
                masked_attn = attn_mask.repeat(B, 1)
                local_tok_idxs = [p - w_start + 1 for p in batch_pos]
                for row_i, tok_i in enumerate(local_tok_idxs):
                    masked_ids[row_i, tok_i] = mask_id

                logits = self._model(input_ids=masked_ids, attention_mask=masked_attn).logits
                row_indices = torch.arange(B, device=self.device)
                tok_tensor = torch.tensor(local_tok_idxs, device=self.device)
                pos_logits = logits[row_indices, tok_tensor].float()
                log_probs = torch.log_softmax(pos_logits, dim=-1)
                aa_log_probs = log_probs[:, aa_token_ids].cpu().numpy()  # (B, 20)
                aa_probs = np.exp(aa_log_probs)
                aa_probs_norm = aa_probs / np.maximum(aa_probs.sum(axis=1, keepdims=True), 1e-12)
                entropy = -(aa_probs_norm * np.log(np.maximum(aa_probs_norm, 1e-12))).sum(axis=1)

                for row_i, global_pos in enumerate(batch_pos):
                    wt_aa = seq[global_pos]
                    wt_idx = AA_ORDER.find(wt_aa)
                    wt_lp = aa_log_probs[row_i, wt_idx] if wt_idx >= 0 else float(aa_log_probs[row_i].mean())
                    llr_matrix[global_pos] = aa_log_probs[row_i] - wt_lp
                    site_entropy[global_pos] = float(entropy[row_i])
                    wt_probs[global_pos] = float(aa_probs_norm[row_i, wt_idx]) if wt_idx >= 0 else 0.05

        return {
            "embeddings": site_embeddings,
            "llr_matrix": llr_matrix,
            "site_entropy": site_entropy,
            "wt_prob": wt_probs,
        }

    @torch.inference_mode()
    def score_sequence_mean_embedding(self, sequence: str) -> np.ndarray:
        """Return L2-normalized mean pooled ESM2 embedding for an arbitrary protein sequence."""
        self._ensure_loaded()
        assert self._tokenizer is not None and self._model is not None

        seq = sequence.strip().upper().replace("*", "")[:1020]
        enc = self._tokenizer(seq, return_tensors="pt", add_special_tokens=True)
        out = self._model(
            input_ids=enc["input_ids"].to(self.device),
            attention_mask=enc["attention_mask"].to(self.device),
            output_hidden_states=True,
        )
        emb = out.hidden_states[-1][0, 1 : 1 + len(seq)].float().mean(dim=0).cpu().numpy()
        norm = float(np.linalg.norm(emb))
        return emb / norm if norm > 0 else emb


@lru_cache(maxsize=1)
def get_esm2_extractor() -> ESM2FeatureExtractor:
    """Return cached ESM2 feature extractor singleton."""
    return ESM2FeatureExtractor()


def load_or_compute_spike_esm2_cache(
    spike_sequence: str,
    cache_path: Path | None = None,
    force: bool = False,
) -> dict[str, np.ndarray]:
    """Load cached Spike ESM2 site features or compute them on GPU."""
    settings = get_settings()
    path = cache_path or (settings.ARTIFACTS_DIR / "esm2_spike_site_features.npz")
    if path.exists() and not force:
        data = np.load(path)
        return {k: data[k] for k in data.files}

    extractor = get_esm2_extractor()
    feats = extractor.extract_protein_site_features(spike_sequence, batch_size=32)
    path.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(path, **feats)
    logger.info("Saved Spike ESM2 feature cache to %s", path)
    return feats


def load_or_compute_named_esm2_cache(
    cache_name: str,
    sequence: str,
    force: bool = False,
) -> dict[str, np.ndarray] | None:
    """Load or lazily compute ESM2 per-site features for a named viral reference protein."""
    settings = get_settings()
    path = settings.ARTIFACTS_DIR / f"esm2_{cache_name}_site_features.npz"
    if path.exists() and not force:
        data = np.load(path)
        return {k: data[k] for k in data.files}
    try:
        return load_or_compute_spike_esm2_cache(sequence, cache_path=path, force=force)
    except Exception as exc:  # noqa: BLE001
        logger.warning("ESM2 cache generation skipped for %s (using biochemical fallback): %s", cache_name, exc)
        return None
