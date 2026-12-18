"""Train all MED-02 models, verify zero leakage, and generate EVAL_REPORT.md."""

from __future__ import annotations

import json

from app.core.logging import configure_logging
from app.db.repository import get_repository
from app.ml.report_generator import generate_eval_report
from app.ml.trainer import train_and_evaluate_all

if __name__ == "__main__":
    configure_logging()
    summary = train_and_evaluate_all()
    report_path = generate_eval_report()
    report_md = report_path.read_text(encoding="utf-8")
    root_report = report_path.parent.parent / "EVAL_REPORT.md"
    root_report.write_text(report_md, encoding="utf-8")
    eval_id = get_repository().save_evaluation_report(summary, report_md)
    print(f"Generated evaluation report: {report_path} and {root_report} (db id={eval_id})")
    print(json.dumps(summary["benchmarks"], indent=2))
