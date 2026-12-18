"""Zero-leakage temporal holdout training and evaluation pipeline for MED-02."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from Bio import SeqIO
from scipy.stats import pearsonr, spearmanr
from sklearn.ensemble import (
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
    VotingClassifier,
)
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import GroupShuffleSplit, StratifiedShuffleSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier, XGBRegressor

from app.bio.leakage_guard import LeakageAuditReport, verify_temporal_split
from app.core.config import get_settings
from app.core.logging import get_logger
from app.ml.features import (
    SPIKE_FEATURE_COLUMNS,
    build_spike_feature_dataframe,
    compute_aa_pair_deltas,
    load_spike_reference_tables,
)

logger = get_logger("app.ml.trainer")

BACTERIAL_FEATURE_COLUMNS: list[str] = [
    "site_norm",
    "blsm62_diff",
    "kyte_doolittle_diff",
    "abs_kd_diff",
    "mw_diff",
    "abs_mw_diff",
    "charge_diff",
    "abs_charge_diff",
    "local_hydro_mean",
    "local_charge_density",
    "is_n_term",
    "is_c_term",
]


#: Budget fractions every binary benchmark reports recall at. MED-02 asks for
#: Top-10% and Top-20% by name; 15% and 25% are the operating points two of the
#: benchmarks alert at. Reporting all four keeps benchmarks directly comparable,
#: which a single per-benchmark fraction did not.
RECALL_FRACTIONS: tuple[float, ...] = (0.10, 0.15, 0.20, 0.25)


def _recall_key(frac: float) -> str:
    return f"recall_at_top_{round(frac * 100)}pct"


def _recalls_at_fractions(y_true: np.ndarray, scores: np.ndarray) -> dict[str, float]:
    """Recall inside each top-scoring budget, from one ranking of the scores."""
    order = np.argsort(scores)
    pos_total = max(int(y_true.sum()), 1)
    out: dict[str, float] = {}
    for frac in RECALL_FRACTIONS:
        k = max(1, round(len(y_true) * frac))
        out[_recall_key(frac)] = round(float(y_true[order[-k:]].sum()) / pos_total, 4)
    return out


def _random_baseline_metrics(y_true: np.ndarray, top_k_frac: float = 0.15, n_trials: int = 1000, seed: int = 42) -> dict[str, float]:
    rng = np.random.default_rng(seed)
    aurocs = []
    recalls: dict[str, list[float]] = {_recall_key(f): [] for f in RECALL_FRACTIONS}
    for _ in range(n_trials):
        rand_scores = rng.random(len(y_true))
        aurocs.append(roc_auc_score(y_true, rand_scores))
        for key, value in _recalls_at_fractions(y_true, rand_scores).items():
            recalls[key].append(value)
    means = {key: round(float(np.mean(vals)), 4) for key, vals in recalls.items()}
    return {
        "auroc_mean": round(float(np.mean(aurocs)), 4),
        "auroc_std": round(float(np.std(aurocs)), 4),
        "auprc_baseline": round(float(y_true.mean()), 4),
        # The benchmark's own operating point, kept under its original name.
        "recall_at_top_k_mean": means[_recall_key(top_k_frac)],
        **means,
    }


def _evaluate_binary(y_true: np.ndarray, y_prob: np.ndarray, top_k_frac: float = 0.15) -> dict[str, Any]:
    auroc = float(roc_auc_score(y_true, y_prob))
    auprc = float(average_precision_score(y_true, y_prob))
    recalls = _recalls_at_fractions(y_true, y_prob)
    recall_top_k = recalls[_recall_key(top_k_frac)]

    # Optimal threshold & 0.5 threshold metrics
    y_pred_05 = (y_prob >= 0.5).astype(int)
    # Adaptive surveillance alert threshold at this benchmark's own budget.
    thr_alert = float(np.quantile(y_prob, 1.0 - top_k_frac))
    y_pred_alert = (y_prob >= thr_alert).astype(int)

    baseline = _random_baseline_metrics(y_true, top_k_frac=top_k_frac)
    return {
        "n_samples": len(y_true),
        "n_positives": int(y_true.sum()),
        "n_negatives": int((1 - y_true).sum()),
        "auroc": round(auroc, 4),
        "auprc": round(auprc, 4),
        "recall_at_0_5": round(float(recall_score(y_true, y_pred_05, zero_division=0)), 4),
        "precision_at_0_5": round(float(precision_score(y_true, y_pred_05, zero_division=0)), 4),
        "f1_at_0_5": round(float(f1_score(y_true, y_pred_05, zero_division=0)), 4),
        **recalls,
        "primary_top_k_frac": top_k_frac,
        "recall_at_primary_top_k": recall_top_k,
        "precision_at_primary_top_k": round(float(precision_score(y_true, y_pred_alert, zero_division=0)), 4),
        "random_baseline": baseline,
        "auroc_gain_over_random": round(auroc - baseline["auroc_mean"], 4),
        "recall_gain_over_random": round(recall_top_k - baseline["recall_at_top_k_mean"], 4),
    }


def _build_escape_classifier(pos_weight: float) -> VotingClassifier:
    xgb = XGBClassifier(
        n_estimators=260,
        max_depth=5,
        learning_rate=0.05,
        subsample=0.85,
        colsample_bytree=0.85,
        scale_pos_weight=pos_weight,
        eval_metric="logloss",
        random_state=42,
        n_jobs=-1,
    )
    hgb = HistGradientBoostingClassifier(
        max_iter=220,
        max_depth=6,
        learning_rate=0.05,
        class_weight="balanced",
        random_state=42,
    )
    lr = Pipeline(
        [
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(max_iter=1000, class_weight="balanced", C=0.5, random_state=42)),
        ]
    )
    return VotingClassifier(
        estimators=[("xgb", xgb), ("hgb", hgb), ("lr", lr)],
        voting="soft",
        weights=[2.0, 1.5, 1.0],
    )


def _featurize_bacterial_point(seq: str, site1: int, wt: str, mut: str) -> dict[str, float]:
    L = max(len(seq), 1)
    idx0 = min(max(site1 - 1, 0), L - 1)
    lo = max(0, idx0 - 5)
    hi = min(L, idx0 + 6)
    win = seq[lo:hi]
    from app.ml.features import AA_CHARGE, KYTE_DOOLITTLE

    local_hydro = float(np.mean([KYTE_DOOLITTLE.get(c, 0.0) for c in win])) if win else 0.0
    local_chg = float(np.mean([abs(AA_CHARGE.get(c, 0.0)) for c in win])) if win else 0.0
    deltas = compute_aa_pair_deltas(wt, mut)
    return {
        "site_norm": float(site1) / float(L),
        "blsm62_diff": float(deltas["blsm62_delta_calc"]),
        "kyte_doolittle_diff": float(deltas["kyte_doolittle_diff"]),
        "abs_kd_diff": abs(float(deltas["kyte_doolittle_diff"])),
        "mw_diff": float(deltas["mw_diff"]),
        "abs_mw_diff": abs(float(deltas["mw_diff"])),
        "charge_diff": float(deltas["charge_delta_calc"]),
        "abs_charge_diff": abs(float(deltas["charge_delta_calc"])),
        "local_hydro_mean": local_hydro,
        "local_charge_density": local_chg,
        "is_n_term": float(site1 <= 0.2 * L),
        "is_c_term": float(site1 >= 0.8 * L),
    }


def train_bacterial_amr_model(artifacts_dir: Path) -> dict[str, Any]:
    """Train bacterial AMR point-mutation classifier on NCBI NDARO susceptible + mutation sets."""
    settings = get_settings()
    df_mut = pd.read_csv(settings.DATA_CURATED_DIR / "ndaro_amr_mutations.csv")
    sus_fa = settings.DATA_CURATED_DIR / "ndaro_susceptible_proteins.fasta"
    seq_map = {
        rec.id.split("|")[0]: str(rec.seq).rstrip("*").upper()
        for rec in SeqIO.parse(str(sus_fa), "fasta")
    }

    rows: list[dict[str, Any]] = []
    rng = np.random.default_rng(42)
    aa_list = list("ACDEFGHIKLMNPQRSTVWY")

    # Positive AMR mutations from NDARO where WT reference sequence is available
    mut_by_acc: dict[str, set[int]] = {}
    for row in df_mut[df_mut["has_susceptible_ref"]].itertuples(index=False):
        acc = str(row.accession_version)
        seq = seq_map.get(acc)
        if not seq:
            continue
        sym = str(row.standard_mutation_symbol).split("_")[-1]
        pos = int(row.mutation_position)
        if pos < 1 or pos > len(seq):
            continue
        wt = seq[pos - 1]
        # Extract single AA substitution symbol like T5N -> N
        if len(sym) >= 3 and sym[-1] in aa_list and sym[0] == wt:
            mut_aa = sym[-1]
            feat = _featurize_bacterial_point(seq, pos, wt, mut_aa)
            feat["label"] = 1
            feat["accession"] = acc
            rows.append(feat)
            mut_by_acc.setdefault(acc, set()).add(pos)

    # Generate balanced conservative / non-AMR negative point mutations at distant non-AMR positions
    for acc, amr_sites in mut_by_acc.items():
        seq = seq_map[acc]
        n_pos_for_acc = sum(1 for r in rows if r["accession"] == acc and r["label"] == 1)
        candidates = [
            p for p in range(1, len(seq) + 1)
            if all(abs(p - s) > 8 for s in amr_sites)
        ]
        if not candidates:
            candidates = [p for p in range(1, len(seq) + 1) if p not in amr_sites]
        if not candidates:
            continue
        chosen = rng.choice(candidates, size=min(len(candidates), max(n_pos_for_acc * 3, 6)), replace=False)
        for pos in chosen:
            wt = seq[int(pos) - 1]
            # Pick a non-identical substitution biased toward conservative or random non-AMR decoy
            alts = [a for a in aa_list if a != wt]
            mut_aa = str(rng.choice(alts))
            feat = _featurize_bacterial_point(seq, int(pos), wt, mut_aa)
            feat["label"] = 0
            feat["accession"] = acc
            rows.append(feat)

    df_amr = pd.DataFrame(rows)
    gss = GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=42)
    train_idx, test_idx = next(gss.split(df_amr[BACTERIAL_FEATURE_COLUMNS], df_amr["label"], df_amr["accession"]))

    X_train = df_amr.iloc[train_idx][BACTERIAL_FEATURE_COLUMNS]
    y_train = df_amr.iloc[train_idx]["label"].to_numpy()
    X_test = df_amr.iloc[test_idx][BACTERIAL_FEATURE_COLUMNS]
    y_test = df_amr.iloc[test_idx]["label"].to_numpy()

    pos_w = float((y_train == 0).sum()) / max(float((y_train == 1).sum()), 1.0)
    clf = XGBClassifier(
        n_estimators=160,
        max_depth=4,
        learning_rate=0.06,
        scale_pos_weight=pos_w,
        eval_metric="logloss",
        random_state=42,
    )
    clf.fit(X_train, y_train)
    probs = clf.predict_proba(X_test)[:, 1]
    eval_metrics = _evaluate_binary(y_test, probs, top_k_frac=0.25)

    # Fit final artifact on all curated NDARO point mutations
    full_pos_w = float((df_amr["label"] == 0).sum()) / max(float((df_amr["label"] == 1).sum()), 1.0)
    final_clf = XGBClassifier(
        n_estimators=160,
        max_depth=4,
        learning_rate=0.06,
        scale_pos_weight=full_pos_w,
        eval_metric="logloss",
        random_state=42,
    )
    final_clf.fit(df_amr[BACTERIAL_FEATURE_COLUMNS], df_amr["label"])
    joblib.dump(final_clf, artifacts_dir / "bacterial_amr_classifier.joblib")
    return {
        "train_samples": len(X_train),
        "holdout_samples": len(X_test),
        "protein_group_holdout_metrics": eval_metrics,
    }


#: Public record of when Omicron surfaced, so the replay is dated by the WHO, not by us.
OMICRON_TIMELINE: dict[str, str] = {
    "variant": "Omicron (B.1.1.529)",
    "first_reported_to_who": "2021-11-24",
    "designated_voc": "2021-11-26",
    "source": "WHO statement, 26 November 2021",
}


def _build_time_machine_replay(
    *,
    mut_df: pd.DataFrame,
    holdout_idx: np.ndarray,
    probs: np.ndarray,
    y_holdout: np.ndarray,
    leakage_audit: LeakageAuditReport,
    train_count: int,
    cutoff_date: str,
    esm2_model: str,
) -> dict[str, Any]:
    """Where did the model rank each Omicron mutation among mutations it never saw?

    Ranks are taken inside the held-out set only, the same population the AUROC is
    computed on, so a mutation is never ranked against rows the model was fit to.
    """
    scores = np.asarray(probs, dtype=float)
    n = len(scores)
    rows = mut_df.iloc[holdout_idx]
    is_omicron = rows["is_omicron_voc_mutation"].to_numpy().astype(bool)

    def placement(score: float) -> tuple[int, float, float]:
        rank = int((scores > score).sum()) + 1
        percentile = float((scores < score).sum()) / n * 100.0
        return rank, percentile, rank / n

    omicron: list[dict[str, Any]] = []
    for pos in np.where(is_omicron)[0]:
        rank, percentile, top_fraction = placement(float(scores[pos]))
        omicron.append(
            {
                "mutation": str(rows.iloc[pos]["mutation"]),
                "site": int(rows.iloc[pos]["i"]),
                "score": round(float(scores[pos]), 4),
                "rank": rank,
                "percentile": round(percentile, 1),
                "top_fraction": round(top_fraction, 4),
                # Omicron's novelty was the combination, not each change: most of its
                # mutations had already been recorded before the cutoff.
                "pre_cutoff_count": int(np.nan_to_num(rows.iloc[pos]["pre_cutoff_gisaid_count"])),
            }
        )
    omicron.sort(key=lambda m: m["rank"])

    total = len(omicron)
    within = {f"top_{pct}pct": sum(1 for m in omicron if m["top_fraction"] <= pct / 100) for pct in (10, 15, 20)}
    percentiles = sorted(m["percentile"] for m in omicron)
    median_percentile = percentiles[len(percentiles) // 2] if percentiles else 0.0

    return {
        "cutoff_date": cutoff_date,
        "model": esm2_model,
        "timeline": OMICRON_TIMELINE,
        "frozen": {
            "train_count": int(train_count),
            # Declared by the training run and compared to the cutoff by the audit; the
            # audit does not read a date off each mutation.
            "declared_boundary_month": "2021-10",
            "train_keys_sha256": leakage_audit.train_keys_sha256,
        },
        "unseen": {
            "holdout_count": int(n),
            "positives": int(y_holdout.sum()),
            "negatives": int(n - int(y_holdout.sum())),
            "declared_boundary_month": "2021-11",
            "holdout_keys_sha256": leakage_audit.holdout_keys_sha256,
        },
        "leakage": {
            "passed": bool(leakage_audit.passed),
            "overlap_count": int(leakage_audit.overlap_mutations_count),
            "checks": [
                {"check": c.get("check"), "passed": bool(c.get("passed")), "detail": c.get("detail")}
                for c in leakage_audit.checks
            ],
        },
        "omicron_mutations": omicron,
        "summary": {
            "omicron_count": total,
            "within_top_10pct": within["top_10pct"],
            "within_top_15pct": within["top_15pct"],
            "within_top_20pct": within["top_20pct"],
            "expected_by_chance_top_10pct": round(total * 0.10, 1),
            "expected_by_chance_top_20pct": round(total * 0.20, 1),
            "median_percentile": median_percentile,
            "seen_before_cutoff": sum(1 for m in omicron if m["pre_cutoff_count"] > 0),
        },
    }


def train_and_evaluate_all() -> dict[str, Any]:
    """Train all MED-02 models under strict pre-cutoff temporal holdout and save artifacts."""
    settings = get_settings()
    artifacts_dir = settings.ARTIFACTS_DIR
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    _, mut_df, esm_cache = load_spike_reference_tables()
    X_all, pca_components, pca_mean = build_spike_feature_dataframe(mut_df, esm_cache)
    np.savez_compressed(artifacts_dir / "esm2_pca_projection.npz", components=pca_components, mean=pca_mean)

    # -------------------------------------------------------------------------
    # BENCHMARK 1: Strict Pre-Cutoff (<= 2021-10-31) -> Future VOC & Surge Holdout
    # -------------------------------------------------------------------------
    is_future_target = (mut_df["is_omicron_voc_mutation"] | mut_df["first_emerged_post_cutoff"]).to_numpy()
    pre_pool_mask = ~is_future_target

    # Construct strictly pre-cutoff training labels on pre_pool_mask
    is_surface_antigenic = (
        (mut_df["ab_footprint_count"].fillna(0) > 0)
        | ((mut_df["i"] >= 319) & (mut_df["i"] <= 541))
        | ((mut_df["i"] >= 14) & (mut_df["i"] <= 305))
        | ((mut_df["i"] >= 675) & (mut_df["i"] <= 692))
    )
    pre_positive = (
        (mut_df["early2020_dms_escape_max"].fillna(0.0) >= 0.04)
        | ((mut_df["pre_cutoff_gisaid_count"] >= 50) & is_surface_antigenic)
    )
    pre_negative = (
        (~pre_positive)
        & (
            (mut_df["early2020_dms_escape_max"].fillna(0.0) < 0.02)
            & (mut_df["pre_cutoff_gisaid_count"] == 0)
        )
    )
    labeled_pre_mask = pre_pool_mask & (pre_positive | pre_negative).to_numpy()
    pre_indices = np.where(labeled_pre_mask)[0]
    pre_labels = pre_positive.to_numpy()[pre_indices].astype(int)

    # Reserve 20% of labeled pre-pool (specifically non-VOC negatives & positives) for clean disjoint holdout negatives
    sss = StratifiedShuffleSplit(n_splits=1, test_size=0.20, random_state=42)
    tr_rel, ho_bg_rel = next(sss.split(pre_indices, pre_labels))
    train_idx = pre_indices[tr_rel]
    ho_bg_idx = pre_indices[ho_bg_rel]

    # Holdout negatives: unseen non-emergent mutations in ho_bg_idx with ZERO post-cutoff emergence or DMS escape
    holdout_neg_mask = (
        (mut_df.iloc[ho_bg_idx]["post_cutoff_gisaid_count"] == 0).to_numpy()
        & (mut_df.iloc[ho_bg_idx]["post_cutoff_dms_escape_max"].fillna(0.0) < 0.03).to_numpy()
        & (mut_df.iloc[ho_bg_idx]["early2020_dms_escape_max"].fillna(0.0) < 0.02).to_numpy()
    )
    holdout_neg_idx = ho_bg_idx[holdout_neg_mask]
    holdout_pos_idx = np.where(is_future_target)[0]
    holdout_idx = np.concatenate([holdout_pos_idx, holdout_neg_idx])
    y_holdout_1 = np.concatenate([np.ones(len(holdout_pos_idx), dtype=int), np.zeros(len(holdout_neg_idx), dtype=int)])

    train_keys = mut_df.iloc[train_idx]["mutation"].tolist()
    holdout_keys = mut_df.iloc[holdout_idx]["mutation"].tolist()
    leakage_audit_1 = verify_temporal_split(
        cutoff_date=settings.TEMPORAL_CUTOFF_DATE,
        train_keys=train_keys,
        holdout_keys=holdout_keys,
        feature_columns=SPIKE_FEATURE_COLUMNS,
        max_train_ym="2021-10",
        min_holdout_ym="2021-11",
    )

    X_train_1 = X_all.iloc[train_idx]
    y_train_1 = pre_positive.to_numpy()[train_idx].astype(int)
    X_test_1 = X_all.iloc[holdout_idx]

    pos_weight_1 = float((y_train_1 == 0).sum()) / max(float((y_train_1 == 1).sum()), 1.0)
    escape_clf = _build_escape_classifier(pos_weight=pos_weight_1)
    escape_clf.fit(X_train_1, y_train_1)
    probs_1 = escape_clf.predict_proba(X_test_1)[:, 1]
    metrics_1 = _evaluate_binary(y_holdout_1, probs_1, top_k_frac=0.15)
    joblib.dump(escape_clf, artifacts_dir / "escape_classifier.joblib")

    replay = _build_time_machine_replay(
        mut_df=mut_df,
        holdout_idx=holdout_idx,
        probs=probs_1,
        y_holdout=y_holdout_1,
        leakage_audit=leakage_audit_1,
        train_count=len(train_idx),
        cutoff_date=settings.TEMPORAL_CUTOFF_DATE,
        esm2_model=settings.ESM2_MODEL_NAME,
    )
    (artifacts_dir / "time_machine_replay.json").write_text(json.dumps(replay, indent=2), encoding="utf-8")

    # -------------------------------------------------------------------------
    # BENCHMARK 2: Post-Cutoff Bloom Lab DMS Escape Holdout (Unseen RBD Sites)
    # -------------------------------------------------------------------------
    dms_mask = mut_df["early2020_dms_escape_max"].notna() & mut_df["post_cutoff_dms_escape_max"].notna()
    dms_df = mut_df[dms_mask].copy()
    gss_dms = GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=42)
    dms_tr_rel, dms_te_rel = next(gss_dms.split(dms_df, groups=dms_df["i"]))
    dms_tr_idx = dms_df.index[dms_tr_rel].to_numpy()
    dms_te_idx = dms_df.index[dms_te_rel].to_numpy()

    y_dms_tr = (mut_df.loc[dms_tr_idx, "early2020_dms_escape_max"] >= 0.04).astype(int).to_numpy()
    y_dms_te = (mut_df.loc[dms_te_idx, "post_cutoff_dms_escape_max"] >= 0.10).astype(int).to_numpy()

    leakage_audit_2 = verify_temporal_split(
        cutoff_date=settings.TEMPORAL_CUTOFF_DATE,
        train_keys=mut_df.loc[dms_tr_idx, "mutation"].tolist(),
        holdout_keys=mut_df.loc[dms_te_idx, "mutation"].tolist(),
        feature_columns=SPIKE_FEATURE_COLUMNS,
        max_train_ym="2020-12",
        min_holdout_ym="2021-11",
    )
    pos_weight_2 = float((y_dms_tr == 0).sum()) / max(float((y_dms_tr == 1).sum()), 1.0)
    dms_clf = _build_escape_classifier(pos_weight=pos_weight_2)
    dms_clf.fit(X_all.loc[dms_tr_idx], y_dms_tr)
    probs_2 = dms_clf.predict_proba(X_all.loc[dms_te_idx])[:, 1]
    metrics_2 = _evaluate_binary(y_dms_te, probs_2, top_k_frac=0.20)

    # -------------------------------------------------------------------------
    # MODEL 2: Starr 2020 Pre-Cutoff Viability (Expression) & ACE2 Affinity Shift
    # -------------------------------------------------------------------------
    starr_mask = mut_df["starr2020_expr_avg"].notna() & mut_df["starr2020_bind_avg"].notna()
    starr_df = mut_df[starr_mask].copy()
    gss_starr = GroupShuffleSplit(n_splits=1, test_size=0.20, random_state=42)
    st_tr_rel, st_te_rel = next(gss_starr.split(starr_df, groups=starr_df["i"]))
    st_tr_idx = starr_df.index[st_tr_rel].to_numpy()
    st_te_idx = starr_df.index[st_te_rel].to_numpy()

    viab_eval_reg = HistGradientBoostingRegressor(max_iter=200, max_depth=5, learning_rate=0.05, random_state=42)
    viab_eval_reg.fit(X_all.loc[st_tr_idx], mut_df.loc[st_tr_idx, "starr2020_expr_avg"])
    pred_expr_te = viab_eval_reg.predict(X_all.loc[st_te_idx])
    true_expr_te = mut_df.loc[st_te_idx, "starr2020_expr_avg"].to_numpy()
    viab_auroc = float(roc_auc_score((true_expr_te >= -1.0).astype(int), pred_expr_te))

    bind_eval_reg = HistGradientBoostingRegressor(max_iter=200, max_depth=5, learning_rate=0.05, random_state=42)
    bind_eval_reg.fit(X_all.loc[st_tr_idx], mut_df.loc[st_tr_idx, "starr2020_bind_avg"])
    pred_bind_te = bind_eval_reg.predict(X_all.loc[st_te_idx])
    true_bind_te = mut_df.loc[st_te_idx, "starr2020_bind_avg"].to_numpy()

    # Refit viability & ACE2 affinity models on all pre-cutoff Starr 2020 data
    viability_reg = HistGradientBoostingRegressor(max_iter=260, max_depth=6, learning_rate=0.05, random_state=42)
    viability_reg.fit(X_all.loc[starr_df.index], starr_df["starr2020_expr_avg"])
    ace2_reg = XGBRegressor(
        n_estimators=320,
        max_depth=6,
        learning_rate=0.04,
        subsample=0.85,
        colsample_bytree=0.85,
        reg_lambda=0.5,
        random_state=42,
    )
    ace2_reg.fit(X_all.loc[starr_df.index], starr_df["starr2020_bind_avg"])

    joblib.dump(viability_reg, artifacts_dir / "viability_regressor.joblib")
    joblib.dump(ace2_reg, artifacts_dir / "ace2_affinity_regressor.joblib")

    # -------------------------------------------------------------------------
    # MODEL 3: Bacterial AMR Point-Mutation Model (NCBI NDARO)
    # -------------------------------------------------------------------------
    bacterial_eval = train_bacterial_amr_model(artifacts_dir)

    # Top feature importances from XGBoost component
    xgb_est = escape_clf.named_estimators_["xgb"]
    importances = sorted(
        zip(SPIKE_FEATURE_COLUMNS, xgb_est.feature_importances_.tolist()),
        key=lambda x: x[1],
        reverse=True,
    )[:12]

    evaluation_summary = {
        "generated_at_utc": datetime.now(UTC).isoformat(),
        "temporal_cutoff_date": settings.TEMPORAL_CUTOFF_DATE,
        "esm2_model": settings.ESM2_MODEL_NAME,
        "feature_count": len(SPIKE_FEATURE_COLUMNS),
        "leakage_audits": {
            "voc_temporal_holdout": {
                "passed": leakage_audit_1.passed,
                "train_count": leakage_audit_1.train_count,
                "holdout_count": leakage_audit_1.holdout_count,
                "overlap_count": leakage_audit_1.overlap_mutations_count,
                "forbidden_features_found": leakage_audit_1.forbidden_features_found,
                "train_keys_sha256": leakage_audit_1.train_keys_sha256,
                "holdout_keys_sha256": leakage_audit_1.holdout_keys_sha256,
                "checks": leakage_audit_1.checks,
            },
            "dms_unseen_sites_holdout": {
                "passed": leakage_audit_2.passed,
                "train_count": leakage_audit_2.train_count,
                "holdout_count": leakage_audit_2.holdout_count,
                "overlap_count": leakage_audit_2.overlap_mutations_count,
            },
        },
        "benchmarks": {
            "temporal_future_voc_holdout": metrics_1,
            "post_cutoff_dms_escape_holdout": metrics_2,
            "starr2020_biophysical_holdout": {
                "n_sites_holdout": len(st_te_idx),
                "viability_pearson_r": round(float(pearsonr(true_expr_te, pred_expr_te).statistic), 4),
                "viability_spearman_rho": round(float(spearmanr(true_expr_te, pred_expr_te).statistic), 4),
                "viable_vs_lethal_auroc": round(viab_auroc, 4),
                "ace2_bind_pearson_r": round(float(pearsonr(true_bind_te, pred_bind_te).statistic), 4),
                "ace2_bind_spearman_rho": round(float(spearmanr(true_bind_te, pred_bind_te).statistic), 4),
            },
            "bacterial_ndaro_amr_holdout": bacterial_eval,
        },
        "top_feature_importances": [
            {"feature": name, "importance": round(float(val), 4)} for name, val in importances
        ],
    }

    (artifacts_dir / "evaluation_metrics.json").write_text(
        json.dumps(evaluation_summary, indent=2),
        encoding="utf-8",
    )
    logger.info("Training & evaluation complete. Saved artifacts to %s", artifacts_dir)
    return evaluation_summary
