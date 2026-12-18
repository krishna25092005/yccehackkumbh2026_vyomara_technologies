"""PATHOSCOPE MED-02 Backend Package."""

import os

# Force PyTorch backend in HuggingFace transformers (avoid unrelated TF/NumPy conflicts)
os.environ.setdefault("USE_TF", "0")
os.environ.setdefault("USE_TORCH", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

__version__ = "0.1.0"
