"""Train all MED-02 models, verify zero leakage, and generate EVAL_REPORT.md."""

from __future__ import annotations

import json

from app.core.logging import configure_logging
from app.ml.report_generator import generate_eval_report
from app.ml.trainer import train_and_evaluate_all

if __name__ == "__main__":
    configure_logging()
    summary = train_and_evaluate_all()
    report_path = generate_eval_report()
    root_report = report_path.parent.parent / "EVAL_REPORT.md"
    root_report.write_text(report_path.read_text(encoding="utf-8"), encoding="utf-8")
    print(f"Generated evaluation report: {report_path} and {root_report}")
    print(json.dumps(summary["benchmarks"], indent=2))
