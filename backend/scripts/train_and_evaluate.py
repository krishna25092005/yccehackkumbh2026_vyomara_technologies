"""Train all MED-02 models, verify zero leakage, and emit evaluation summary."""

from __future__ import annotations

import json

from app.core.logging import configure_logging
from app.ml.trainer import train_and_evaluate_all

if __name__ == "__main__":
    configure_logging()
    summary = train_and_evaluate_all()
    print(json.dumps(summary, indent=2))
