"""Strict temporal split hygiene and zero-data-leakage verification utilities."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Iterable

FORBIDDEN_POST_CUTOFF_FEATURES: tuple[str, ...] = (
    "post_cutoff_gisaid_count",
    "post_cutoff_months_active",
    "post_cutoff_dms_escape_mean",
    "post_cutoff_dms_escape_max",
    "calc_site_escape_mean",
    "calc_site_escape_max",
    "is_omicron_voc_mutation",
    "first_emerged_post_cutoff",
)


@dataclass
class LeakageAuditReport:
    """Cryptographic and structural verification that zero future data leaked into training."""

    cutoff_date: str
    verified_at_utc: str
    train_count: int
    holdout_count: int
    feature_columns: list[str]
    overlap_mutations_count: int
    forbidden_features_found: list[str]
    train_keys_sha256: str
    holdout_keys_sha256: str
    passed: bool
    checks: list[dict[str, str | bool]] = field(default_factory=list)


def _hash_keys(keys: Iterable[str]) -> str:
    h = hashlib.sha256()
    for item in sorted(set(keys)):
        h.update(item.encode("utf-8"))
        h.update(b"\n")
    return h.hexdigest()


def verify_temporal_split(
    *,
    cutoff_date: str,
    train_keys: Iterable[str],
    holdout_keys: Iterable[str],
    feature_columns: Iterable[str],
    max_train_ym: str | None = None,
    min_holdout_ym: str | None = None,
) -> LeakageAuditReport:
    """Assert disjoint train/holdout splits and zero post-cutoff feature leakage."""
    train_set = set(train_keys)
    holdout_set = set(holdout_keys)
    overlap = sorted(train_set & holdout_set)
    feat_list = list(feature_columns)
    forbidden = [f for f in feat_list if f in FORBIDDEN_POST_CUTOFF_FEATURES or f.startswith("post_cutoff_")]

    cutoff_ym = cutoff_date[:7]
    date_order_ok = True
    if max_train_ym is not None and max_train_ym > cutoff_ym:
        date_order_ok = False
    if min_holdout_ym is not None and min_holdout_ym <= cutoff_ym:
        date_order_ok = False

    checks = [
        {
            "check": "disjoint_mutation_keys",
            "passed": len(overlap) == 0,
            "detail": f"Overlap count = {len(overlap)}",
        },
        {
            "check": "no_post_cutoff_features_in_X",
            "passed": len(forbidden) == 0,
            "detail": f"Forbidden columns in training features: {forbidden}",
        },
        {
            "check": "strict_chronological_boundary",
            "passed": date_order_ok,
            "detail": f"cutoff={cutoff_ym}, max_train_ym={max_train_ym}, min_holdout_ym={min_holdout_ym}",
        },
        {
            "check": "non_empty_splits",
            "passed": len(train_set) > 0 and len(holdout_set) > 0,
            "detail": f"train={len(train_set)}, holdout={len(holdout_set)}",
        },
    ]
    passed = all(bool(c["passed"]) for c in checks)

    report = LeakageAuditReport(
        cutoff_date=cutoff_date,
        verified_at_utc=datetime.now(timezone.utc).isoformat(),
        train_count=len(train_set),
        holdout_count=len(holdout_set),
        feature_columns=feat_list,
        overlap_mutations_count=len(overlap),
        forbidden_features_found=forbidden,
        train_keys_sha256=_hash_keys(train_set),
        holdout_keys_sha256=_hash_keys(holdout_set),
        passed=passed,
        checks=checks,
    )
    if not passed:
        raise AssertionError(f"Temporal leakage audit failed: {json.dumps(checks)}")
    return report
