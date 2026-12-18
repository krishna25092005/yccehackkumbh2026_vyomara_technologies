"""Dual-mode persistence repository (local SQLite fallback + Supabase Postgres/Storage)."""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pandas as pd

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger("app.db.repository")


def _json_dumps(obj: Any) -> str:
    return json.dumps(obj, default=lambda o: o.item() if hasattr(o, "item") else str(o))


def _deterministic_uuid(namespace_key: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, f"pathoscope.med02:{namespace_key}"))


def _rows_with_json(rows: list[sqlite3.Row], json_col: str, target_key: str) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for row in rows:
        item = dict(row)
        item[target_key] = json.loads(item.pop(json_col))
        out.append(item)
    return out


class PersistenceRepository:
    """Unified storage and database interface across SQLite and Supabase (all 9 schema tables)."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self.backend = self.settings.active_db_backend
        self._supabase = None
        if self.backend == "supabase" and self.settings.SUPABASE_URL and self.settings.SUPABASE_SERVICE_ROLE_KEY:
            from supabase import create_client

            self._supabase = create_client(
                self.settings.SUPABASE_URL,
                self.settings.SUPABASE_SERVICE_ROLE_KEY,
            )
        self._init_sqlite()
        self._chat_rooms_synced = False

    def _connect_sqlite(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.settings.LOCAL_SQLITE_PATH))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_sqlite(self) -> None:
        self.settings.ensure_directories()
        with self._connect_sqlite() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS profiles (
                    id TEXT PRIMARY KEY,
                    email TEXT UNIQUE,
                    full_name TEXT,
                    organization TEXT,
                    role TEXT NOT NULL DEFAULT 'researcher',
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS datasets (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    source_url TEXT,
                    version TEXT,
                    temporal_cutoff_date TEXT,
                    sha256 TEXT,
                    row_count INTEGER,
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS analysis_jobs (
                    id TEXT PRIMARY KEY,
                    user_id TEXT,
                    filename TEXT NOT NULL,
                    storage_path TEXT,
                    fasta_sha256 TEXT NOT NULL,
                    record_count INTEGER NOT NULL,
                    threat_count INTEGER NOT NULL,
                    decoy_count INTEGER NOT NULL,
                    non_viable_count INTEGER NOT NULL,
                    status TEXT NOT NULL,
                    results_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS sequence_metadata (
                    id TEXT PRIMARY KEY,
                    job_id TEXT NOT NULL,
                    record_id TEXT NOT NULL,
                    pathogen_match TEXT NOT NULL,
                    classification TEXT NOT NULL,
                    escape_risk REAL NOT NULL,
                    viability_score REAL NOT NULL,
                    receptor_affinity_multiplier REAL NOT NULL DEFAULT 1.0,
                    mutation_count INTEGER NOT NULL DEFAULT 0,
                    seq_sha256 TEXT NOT NULL,
                    mutations_json TEXT NOT NULL DEFAULT '[]',
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS evidence_records (
                    id TEXT PRIMARY KEY,
                    mutation TEXT NOT NULL,
                    site INTEGER,
                    domain TEXT,
                    evidence_source TEXT NOT NULL,
                    escape_score REAL,
                    viability_score REAL,
                    confidence TEXT,
                    publication_cutoff TEXT,
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS tissue_expression (
                    id TEXT PRIMARY KEY,
                    organ TEXT NOT NULL,
                    gene_symbol TEXT NOT NULL,
                    ensembl_id TEXT,
                    hpa_consensus_mean_ntpm REAL,
                    gtex_mean_ntpm REAL,
                    hpa_ihc_max_score REAL,
                    normalized_expression_index REAL NOT NULL,
                    data_quality TEXT,
                    provenance TEXT,
                    UNIQUE (organ, gene_symbol)
                );
                CREATE TABLE IF NOT EXISTS simulation_runs (
                    id TEXT PRIMARY KEY,
                    job_id TEXT,
                    pathogen_profile TEXT NOT NULL,
                    parameters_json TEXT NOT NULL,
                    dominant_organ TEXT NOT NULL,
                    total_systemic_auc REAL NOT NULL,
                    organ_metrics_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS evaluation_reports (
                    id TEXT PRIMARY KEY,
                    temporal_cutoff_date TEXT NOT NULL,
                    esm2_model TEXT NOT NULL,
                    voc_holdout_auroc REAL NOT NULL,
                    dms_holdout_auroc REAL NOT NULL,
                    leakage_audit_passed INTEGER NOT NULL,
                    metrics_json TEXT NOT NULL,
                    report_markdown TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS audit_logs (
                    id TEXT PRIMARY KEY,
                    event_type TEXT NOT NULL,
                    actor TEXT NOT NULL,
                    detail_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS chat_rooms (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    topic TEXT NOT NULL DEFAULT '',
                    description TEXT NOT NULL DEFAULT '',
                    created_by TEXT NOT NULL DEFAULT 'system',
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS chat_messages (
                    id TEXT PRIMARY KEY,
                    room_id TEXT NOT NULL,
                    sender_id TEXT NOT NULL,
                    sender_name TEXT NOT NULL,
                    sender_role TEXT NOT NULL DEFAULT 'researcher',
                    sender_org TEXT,
                    verified_auth INTEGER NOT NULL DEFAULT 0,
                    content TEXT NOT NULL,
                    message_type TEXT NOT NULL DEFAULT 'text',
                    attachment_json TEXT,
                    reply_to_id TEXT,
                    reactions_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_chat_messages_room_created
                    ON chat_messages(room_id, created_at DESC);
                """
            )
            # Upgrade pre-existing SQLite databases missing user_id on analysis_jobs
            cols = {r["name"] for r in conn.execute("PRAGMA table_info(analysis_jobs)").fetchall()}
            if "user_id" not in cols:
                conn.execute("ALTER TABLE analysis_jobs ADD COLUMN user_id TEXT")

    def _supa_insert(self, table: str, rows: dict[str, Any] | list[dict[str, Any]]) -> None:
        if self._supabase is None:
            return
        try:
            self._supabase.table(table).insert(rows).execute()
        except Exception as exc:  # noqa: BLE001
            logger.warning("Supabase %s insert warning: %s", table, exc)

    def _supa_upsert(
        self,
        table: str,
        rows: dict[str, Any] | list[dict[str, Any]],
        *,
        on_conflict: str | None = None,
    ) -> None:
        if self._supabase is None:
            return
        try:
            query = (
                self._supabase.table(table).upsert(rows, on_conflict=on_conflict)
                if on_conflict
                else self._supabase.table(table).upsert(rows)
            )
            query.execute()
        except Exception as exc:  # noqa: BLE001
            logger.warning("Supabase %s upsert warning: %s", table, exc)

    def _supa_select(
        self,
        table: str,
        columns: str = "*",
        *,
        filters: dict[str, Any] | None = None,
        order_col: str | None = None,
        desc: bool = False,
        limit: int | None = None,
    ) -> list[dict[str, Any]] | None:
        if self._supabase is None:
            return None
        try:
            q = self._supabase.table(table).select(columns)
            for k, v in (filters or {}).items():
                if v is not None:
                    q = q.eq(k, v)
            if order_col:
                q = q.order(order_col, desc=desc)
            if limit is not None:
                q = q.limit(limit)
            resp = q.execute()
            return resp.data if resp.data is not None else []
        except Exception as exc:  # noqa: BLE001
            logger.warning("Supabase %s select fallback to SQLite: %s", table, exc)
            return None

    # ------------------------------------------------------------------
    # Profiles (Auth Users)
    # ------------------------------------------------------------------

    def upsert_profile(
        self,
        *,
        user_id: str,
        email: str | None = None,
        full_name: str | None = None,
        organization: str | None = None,
        role: str = "researcher",
    ) -> dict[str, Any]:
        now = datetime.now(UTC).isoformat()
        with self._connect_sqlite() as conn:
            conn.execute(
                """
                INSERT INTO profiles (id, email, full_name, organization, role, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    email = COALESCE(excluded.email, profiles.email),
                    full_name = COALESCE(excluded.full_name, profiles.full_name),
                    organization = COALESCE(excluded.organization, profiles.organization),
                    role = COALESCE(excluded.role, profiles.role)
                """,
                (user_id, email, full_name, organization, role, now),
            )
        self._supa_upsert(
            "profiles",
            {
                "id": user_id,
                "email": email,
                "full_name": full_name,
                "organization": organization,
                "role": role,
                "created_at": now,
            },
            on_conflict="id",
        )
        return {
            "id": user_id,
            "email": email,
            "full_name": full_name,
            "organization": organization,
            "role": role,
        }

    def get_profile(self, user_id: str) -> dict[str, Any] | None:
        supa_rows = self._supa_select("profiles", filters={"id": user_id}, limit=1)
        if supa_rows:
            return supa_rows[0]
        with self._connect_sqlite() as conn:
            row = conn.execute(
                "SELECT id, email, full_name, organization, role, created_at FROM profiles WHERE id = ?",
                (user_id,),
            ).fetchone()
            return dict(row) if row else None

    # ------------------------------------------------------------------
    # FASTA Storage, Analysis Jobs & Sequence Metadata
    # ------------------------------------------------------------------

    def store_fasta_blob(self, job_id: str, filename: str, content: bytes) -> str:
        """Persist raw uploaded FASTA either to Supabase Storage or local uploads dir."""
        safe_name = Path(filename).name or "upload.fasta"
        rel_path = f"{job_id}_{safe_name}"
        local_dest = self.settings.LOCAL_UPLOAD_DIR / rel_path
        local_dest.write_bytes(content)

        if self._supabase is not None:
            try:
                bucket = self.settings.SUPABASE_STORAGE_BUCKET
                self._supabase.storage.from_(bucket).upload(
                    path=rel_path,
                    file=content,
                    file_options={"content-type": "text/plain", "upsert": "true"},
                )
                return f"supabase://{bucket}/{rel_path}"
            except Exception as exc:  # noqa: BLE001
                logger.warning("Supabase Storage upload failed, keeping local path: %s", exc)
        return str(local_dest)

    def save_analysis_job(self, payload: dict[str, Any], *, user_id: str | None = None, actor: str = "system") -> None:
        now = datetime.now(UTC).isoformat()
        with self._connect_sqlite() as conn:
            conn.execute(
                """
                INSERT INTO analysis_jobs (
                    id, user_id, filename, storage_path, fasta_sha256,
                    record_count, threat_count, decoy_count, non_viable_count,
                    status, results_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload["job_id"],
                    user_id,
                    payload["filename"],
                    payload.get("storage_path"),
                    payload["fasta_sha256"],
                    payload["summary"]["total_records"],
                    payload["summary"]["threats"],
                    payload["summary"]["neutral_decoys"],
                    payload["summary"]["non_viable"],
                    "completed",
                    _json_dumps(payload),
                    now,
                ),
            )

        self._supa_insert(
            "analysis_jobs",
            {
                "id": payload["job_id"],
                "user_id": user_id,
                "filename": payload["filename"],
                "storage_path": payload.get("storage_path"),
                "fasta_sha256": payload["fasta_sha256"],
                "record_count": payload["summary"]["total_records"],
                "threat_count": payload["summary"]["threats"],
                "decoy_count": payload["summary"]["neutral_decoys"],
                "non_viable_count": payload["summary"]["non_viable"],
                "status": "completed",
                "results": payload,
                "created_at": now,
            },
        )

        # Persist per-sequence metadata rows into sequence_metadata
        seq_rows_supa: list[dict[str, Any]] = []
        with self._connect_sqlite() as conn:
            for seq in payload.get("sequences", []):
                seq_row_id = _deterministic_uuid(f"seq:{payload['job_id']}:{seq['record_id']}:{seq['sha256']}")
                muts = seq.get("mutations", [])
                conn.execute(
                    """
                    INSERT OR REPLACE INTO sequence_metadata (
                        id, job_id, record_id, pathogen_match, classification,
                        escape_risk, viability_score, receptor_affinity_multiplier,
                        mutation_count, seq_sha256, mutations_json, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        seq_row_id,
                        payload["job_id"],
                        seq["record_id"],
                        seq["pathogen_match"],
                        seq["classification"],
                        float(seq["aggregate_escape_risk"]),
                        float(seq["viability_score"]),
                        float(seq["receptor_affinity_multiplier"]),
                        int(seq["mutation_count"]),
                        seq["sha256"],
                        _json_dumps(muts),
                        now,
                    ),
                )
                seq_rows_supa.append(
                    {
                        "id": seq_row_id,
                        "job_id": payload["job_id"],
                        "record_id": seq["record_id"],
                        "pathogen_match": seq["pathogen_match"],
                        "classification": seq["classification"],
                        "escape_risk": float(seq["aggregate_escape_risk"]),
                        "viability_score": float(seq["viability_score"]),
                        "receptor_affinity_multiplier": float(seq["receptor_affinity_multiplier"]),
                        "mutation_count": int(seq["mutation_count"]),
                        "seq_sha256": seq["sha256"],
                        "mutations": muts,
                        "created_at": now,
                    }
                )
        if seq_rows_supa:
            self._supa_upsert("sequence_metadata", seq_rows_supa, on_conflict="id")

        self.record_audit(
            event_type="fasta_analysis_completed",
            actor=actor,
            detail={
                "job_id": payload["job_id"],
                "user_id": user_id,
                "filename": payload["filename"],
                "fasta_sha256": payload["fasta_sha256"],
                "summary": payload["summary"],
            },
        )

    def list_analysis_jobs(self, limit: int = 20, *, user_id: str | None = None) -> list[dict[str, Any]]:
        supa_rows = self._supa_select(
            "analysis_jobs",
            columns="id, user_id, filename, storage_path, fasta_sha256, record_count, threat_count, decoy_count, non_viable_count, status, created_at",
            filters={"user_id": user_id} if user_id else None,
            order_col="created_at",
            desc=True,
            limit=limit,
        )
        if supa_rows is not None:
            return supa_rows

        with self._connect_sqlite() as conn:
            if user_id:
                rows = conn.execute(
                    """
                    SELECT id, user_id, filename, storage_path, fasta_sha256, record_count,
                           threat_count, decoy_count, non_viable_count, status, created_at
                    FROM analysis_jobs
                    WHERE user_id = ?
                    ORDER BY created_at DESC
                    LIMIT ?
                    """,
                    (user_id, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT id, user_id, filename, storage_path, fasta_sha256, record_count,
                           threat_count, decoy_count, non_viable_count, status, created_at
                    FROM analysis_jobs
                    ORDER BY created_at DESC
                    LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
            return [dict(r) for r in rows]

    def get_analysis_job(self, job_id: str) -> dict[str, Any] | None:
        supa_rows = self._supa_select("analysis_jobs", columns="results", filters={"id": job_id}, limit=1)
        if supa_rows:
            return supa_rows[0]["results"]

        with self._connect_sqlite() as conn:
            row = conn.execute("SELECT results_json FROM analysis_jobs WHERE id = ?", (job_id,)).fetchone()
            return json.loads(row["results_json"]) if row else None

    def list_sequence_metadata(self, job_id: str) -> list[dict[str, Any]]:
        supa_rows = self._supa_select(
            "sequence_metadata",
            filters={"job_id": job_id},
            order_col="escape_risk",
            desc=True,
        )
        if supa_rows is not None and len(supa_rows) > 0:
            return supa_rows

        with self._connect_sqlite() as conn:
            rows = conn.execute(
                """
                SELECT id, job_id, record_id, pathogen_match, classification,
                       escape_risk, viability_score, receptor_affinity_multiplier,
                       mutation_count, seq_sha256, mutations_json, created_at
                FROM sequence_metadata
                WHERE job_id = ?
                ORDER BY escape_risk DESC
                """,
                (job_id,),
            ).fetchall()
            return _rows_with_json(rows, "mutations_json", "mutations")

    # ------------------------------------------------------------------
    # Simulation Runs
    # ------------------------------------------------------------------

    def save_simulation_run(
        self,
        sim_id: str,
        pathogen_profile: str,
        parameters: dict[str, Any],
        dominant_organ: str,
        total_auc: float,
        organ_metrics: dict[str, Any],
        job_id: str | None = None,
    ) -> None:
        now = datetime.now(UTC).isoformat()
        with self._connect_sqlite() as conn:
            conn.execute(
                """
                INSERT INTO simulation_runs (
                    id, job_id, pathogen_profile, parameters_json,
                    dominant_organ, total_systemic_auc, organ_metrics_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    sim_id,
                    job_id,
                    pathogen_profile,
                    _json_dumps(parameters),
                    dominant_organ,
                    total_auc,
                    _json_dumps(organ_metrics),
                    now,
                ),
            )

        self._supa_insert(
            "simulation_runs",
            {
                "id": sim_id,
                "job_id": job_id,
                "pathogen_profile": pathogen_profile,
                "parameters": parameters,
                "dominant_organ": dominant_organ,
                "total_systemic_auc": total_auc,
                "organ_metrics": organ_metrics,
                "created_at": now,
            },
        )

    def list_simulation_runs(self, limit: int = 20, *, job_id: str | None = None) -> list[dict[str, Any]]:
        supa_rows = self._supa_select(
            "simulation_runs",
            filters={"job_id": job_id} if job_id else None,
            order_col="created_at",
            desc=True,
            limit=limit,
        )
        if supa_rows is not None:
            return supa_rows

        with self._connect_sqlite() as conn:
            if job_id:
                rows = conn.execute(
                    """
                    SELECT id, job_id, pathogen_profile, parameters_json, dominant_organ,
                           total_systemic_auc, organ_metrics_json, created_at
                    FROM simulation_runs
                    WHERE job_id = ?
                    ORDER BY created_at DESC
                    LIMIT ?
                    """,
                    (job_id, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT id, job_id, pathogen_profile, parameters_json, dominant_organ,
                           total_systemic_auc, organ_metrics_json, created_at
                    FROM simulation_runs
                    ORDER BY created_at DESC
                    LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
            return [
                {
                    "id": r["id"],
                    "job_id": r["job_id"],
                    "pathogen_profile": r["pathogen_profile"],
                    "parameters": json.loads(r["parameters_json"]),
                    "dominant_organ": r["dominant_organ"],
                    "total_systemic_auc": r["total_systemic_auc"],
                    "organ_metrics": json.loads(r["organ_metrics_json"]),
                    "created_at": r["created_at"],
                }
                for r in rows
            ]

    def get_simulation_run(self, sim_id: str) -> dict[str, Any] | None:
        supa_rows = self._supa_select("simulation_runs", filters={"id": sim_id}, limit=1)
        if supa_rows:
            return supa_rows[0]

        with self._connect_sqlite() as conn:
            row = conn.execute(
                """
                SELECT id, job_id, pathogen_profile, parameters_json, dominant_organ,
                       total_systemic_auc, organ_metrics_json, created_at
                FROM simulation_runs
                WHERE id = ?
                """,
                (sim_id,),
            ).fetchone()
            if not row:
                return None
            return {
                "id": row["id"],
                "job_id": row["job_id"],
                "pathogen_profile": row["pathogen_profile"],
                "parameters": json.loads(row["parameters_json"]),
                "dominant_organ": row["dominant_organ"],
                "total_systemic_auc": row["total_systemic_auc"],
                "organ_metrics": json.loads(row["organ_metrics_json"]),
                "created_at": row["created_at"],
            }

    # ------------------------------------------------------------------
    # Curated Reference Tables (datasets, tissue_expression, evidence_records, evaluation_reports)
    # ------------------------------------------------------------------

    def sync_datasets_from_manifest(self) -> int:
        """Sync dataset provenance entries from dataset_manifest.json into SQLite + Supabase."""
        manifest_path = self.settings.DATA_CURATED_DIR / "dataset_manifest.json"
        if not manifest_path.exists():
            return 0
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        cutoff = manifest.get("temporal_cutoff_date", self.settings.TEMPORAL_CUTOFF_DATE)
        sources = manifest.get("sources", {})
        raw_files = manifest.get("raw_files", {})
        checksums = manifest.get("curated_checksums_sha256", {})
        summaries = manifest.get("summaries", {})
        now = datetime.now(UTC).isoformat()

        rows_supa: list[dict[str, Any]] = []
        with self._connect_sqlite() as conn:
            for name, url in sources.items():
                ds_id = _deterministic_uuid(f"dataset:{name}")
                raw_name = raw_files.get(name, "")
                sha = checksums.get(raw_name)
                meta = {"raw_file": raw_name, "summaries": summaries}
                conn.execute(
                    """
                    INSERT OR REPLACE INTO datasets (
                        id, name, source_url, version, temporal_cutoff_date,
                        sha256, row_count, metadata_json, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (ds_id, name, url, "curated-v1", cutoff, sha, None, _json_dumps(meta), now),
                )
                rows_supa.append(
                    {
                        "id": ds_id,
                        "name": name,
                        "source_url": url,
                        "version": "curated-v1",
                        "temporal_cutoff_date": cutoff,
                        "sha256": sha,
                        "row_count": None,
                        "metadata": meta,
                        "created_at": now,
                    }
                )
        if rows_supa:
            self._supa_upsert("datasets", rows_supa, on_conflict="id")
        return len(rows_supa)

    def list_datasets(self) -> list[dict[str, Any]]:
        supa_rows = self._supa_select("datasets", order_col="name", desc=False)
        if supa_rows is not None and len(supa_rows) > 0:
            return supa_rows

        with self._connect_sqlite() as conn:
            rows = conn.execute(
                """
                SELECT id, name, source_url, version, temporal_cutoff_date,
                       sha256, row_count, metadata_json, created_at
                FROM datasets
                ORDER BY name ASC
                """
            ).fetchall()
            return _rows_with_json(rows, "metadata_json", "metadata")

    def sync_tissue_expression(self) -> int:
        """Sync curated 95-row HPA/GTEx organ receptor expression table into SQLite + Supabase."""
        csv_path = self.settings.DATA_CURATED_DIR / "organ_receptor_expression.csv"
        if not csv_path.exists():
            return 0
        df = pd.read_csv(csv_path)
        rows_supa: list[dict[str, Any]] = []
        with self._connect_sqlite() as conn:
            for r in df.itertuples(index=False):
                row_id = _deterministic_uuid(f"tissue:{r.organ}:{r.gene_symbol}")
                ihc = None if pd.isna(r.hpa_ihc_max_score) else float(r.hpa_ihc_max_score)
                hpa_mean = None if pd.isna(r.hpa_consensus_mean_ntpm) else float(r.hpa_consensus_mean_ntpm)
                gtex_mean = None if pd.isna(r.gtex_mean_ntpm) else float(r.gtex_mean_ntpm)
                ensembl = None if pd.isna(r.ensembl_id) else str(r.ensembl_id)
                conn.execute(
                    """
                    INSERT OR REPLACE INTO tissue_expression (
                        id, organ, gene_symbol, ensembl_id, hpa_consensus_mean_ntpm,
                        gtex_mean_ntpm, hpa_ihc_max_score, normalized_expression_index,
                        data_quality, provenance
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        row_id,
                        str(r.organ),
                        str(r.gene_symbol),
                        ensembl,
                        hpa_mean,
                        gtex_mean,
                        ihc,
                        float(r.normalized_expression_index),
                        str(r.data_quality),
                        "HPA Consensus RNA + GTEx + Normal IHC",
                    ),
                )
                rows_supa.append(
                    {
                        "id": row_id,
                        "organ": str(r.organ),
                        "gene_symbol": str(r.gene_symbol),
                        "ensembl_id": ensembl,
                        "hpa_consensus_mean_ntpm": hpa_mean,
                        "gtex_mean_ntpm": gtex_mean,
                        "hpa_ihc_max_score": ihc,
                        "normalized_expression_index": float(r.normalized_expression_index),
                        "data_quality": str(r.data_quality),
                        "provenance": "HPA Consensus RNA + GTEx + Normal IHC",
                    }
                )
        if rows_supa:
            self._supa_upsert("tissue_expression", rows_supa, on_conflict="organ,gene_symbol")
        return len(rows_supa)

    def sync_evidence_records(self, max_records: int = 300) -> int:
        """Sync curated pre-cutoff Spike DMS/VOC & NCBI NDARO AMR evidence rows."""
        now = datetime.now(UTC).isoformat()
        rows_supa: list[dict[str, Any]] = []
        spike_csv = self.settings.DATA_CURATED_DIR / "spike_mutations_curated.csv"
        ndaro_csv = self.settings.DATA_CURATED_DIR / "ndaro_amr_mutations.csv"

        entries: list[tuple[str, int | None, str | None, str, float | None, float | None, str, str, dict[str, Any]]] = []
        if spike_csv.exists():
            df_s = pd.read_csv(spike_csv)
            top_s = df_s[
                (df_s["early2020_dms_escape_max"].fillna(0) >= 0.15)
                | (df_s["is_omicron_voc_mutation"].fillna(False))
            ].head(max_records // 2)
            for r in top_s.itertuples(index=False):
                esc = None if pd.isna(r.early2020_dms_escape_max) else float(r.early2020_dms_escape_max)
                viab = None if pd.isna(r.starr2020_expr_avg) else float(r.starr2020_expr_avg)
                pub_cut = "2021-10-31" if not bool(r.is_omicron_voc_mutation) else "2021-11-30"
                entries.append(
                    (
                        str(r.mutation),
                        int(r.i),
                        str(r.domain),
                        "EVEscape_Starr2020_BloomDMS",
                        esc,
                        viab,
                        "experimental_dms" if esc is not None else "voc_surveillance",
                        pub_cut,
                        {"ab_footprint_count": int(r.ab_footprint_count), "is_ace2_contact": bool(r.is_ace2_contact)},
                    )
                )

        if ndaro_csv.exists():
            df_n = pd.read_csv(ndaro_csv).head(max_records // 2)
            for row in df_n.to_dict(orient="records"):
                sym = str(row["standard_mutation_symbol"])
                gene_sym = sym.split("_", 1)[0] if "_" in sym else sym
                cls_val = str(row.get("class") or "AMR")
                entries.append(
                    (
                        sym,
                        int(row["mutation_position"]),
                        gene_sym,
                        "NCBI_NDARO_AMRFinderPlus",
                        0.94,
                        0.90,
                        "curated_ndaro",
                        self.settings.TEMPORAL_CUTOFF_DATE,
                        {
                            "accession": str(row["accession_version"]),
                            "class": cls_val,
                            "subclass": str(row.get("subclass") or ""),
                        },
                    )
                )

        with self._connect_sqlite() as conn:
            for mut, site, dom, src, esc, viab, conf, pub_cut, meta in entries:
                ev_id = _deterministic_uuid(f"evidence:{src}:{mut}")
                conn.execute(
                    """
                    INSERT OR REPLACE INTO evidence_records (
                        id, mutation, site, domain, evidence_source,
                        escape_score, viability_score, confidence,
                        publication_cutoff, metadata_json, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (ev_id, mut, site, dom, src, esc, viab, conf, pub_cut, _json_dumps(meta), now),
                )
                rows_supa.append(
                    {
                        "id": ev_id,
                        "mutation": mut,
                        "site": site,
                        "domain": dom,
                        "evidence_source": src,
                        "escape_score": esc,
                        "viability_score": viab,
                        "confidence": conf,
                        "publication_cutoff": pub_cut,
                        "metadata": meta,
                        "created_at": now,
                    }
                )
        if rows_supa:
            self._supa_upsert("evidence_records", rows_supa, on_conflict="id")
        return len(rows_supa)

    def list_evidence_records(
        self,
        *,
        mutation: str | None = None,
        domain: str | None = None,
        source: str | None = None,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        supa_rows = self._supa_select(
            "evidence_records",
            filters={
                "mutation": mutation,
                "domain": domain,
                "evidence_source": source,
            },
            order_col="site",
            desc=False,
            limit=limit,
        )
        if supa_rows is not None and len(supa_rows) > 0:
            return supa_rows

        clauses = []
        params: list[Any] = []
        if mutation:
            clauses.append("mutation = ?")
            params.append(mutation)
        if domain:
            clauses.append("domain = ?")
            params.append(domain)
        if source:
            clauses.append("evidence_source = ?")
            params.append(source)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(limit)
        with self._connect_sqlite() as conn:
            rows = conn.execute(
                f"""
                SELECT id, mutation, site, domain, evidence_source, escape_score,
                       viability_score, confidence, publication_cutoff, metadata_json, created_at
                FROM evidence_records
                {where}
                ORDER BY site ASC
                LIMIT ?
                """,
                params,
            ).fetchall()
            return _rows_with_json(rows, "metadata_json", "metadata")

    def save_evaluation_report(self, metrics: dict[str, Any], report_markdown: str) -> str:
        """Persist evaluation metrics + generated EVAL_REPORT.md to SQLite + Supabase."""
        now = datetime.now(UTC).isoformat()
        cutoff = str(metrics["temporal_cutoff_date"])
        esm2_model = str(metrics["esm2_model"])
        voc_auroc = float(metrics["benchmarks"]["temporal_future_voc_holdout"]["auroc"])
        dms_auroc = float(metrics["benchmarks"]["post_cutoff_dms_escape_holdout"]["auroc"])
        audit_ok = bool(metrics["leakage_audits"]["voc_temporal_holdout"]["passed"])
        report_id = _deterministic_uuid(f"eval:{cutoff}:{esm2_model}:{metrics.get('generated_at_utc', now)}")

        with self._connect_sqlite() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO evaluation_reports (
                    id, temporal_cutoff_date, esm2_model, voc_holdout_auroc,
                    dms_holdout_auroc, leakage_audit_passed, metrics_json,
                    report_markdown, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    report_id,
                    cutoff,
                    esm2_model,
                    voc_auroc,
                    dms_auroc,
                    int(audit_ok),
                    _json_dumps(metrics),
                    report_markdown,
                    now,
                ),
            )
        self._supa_upsert(
            "evaluation_reports",
            {
                "id": report_id,
                "temporal_cutoff_date": cutoff,
                "esm2_model": esm2_model,
                "voc_holdout_auroc": voc_auroc,
                "dms_holdout_auroc": dms_auroc,
                "leakage_audit_passed": audit_ok,
                "metrics": metrics,
                "report_markdown": report_markdown,
                "created_at": now,
            },
            on_conflict="id",
        )
        return report_id

    def get_latest_evaluation_report(self) -> dict[str, Any] | None:
        supa_rows = self._supa_select(
            "evaluation_reports",
            order_col="created_at",
            desc=True,
            limit=1,
        )
        if supa_rows:
            return supa_rows[0]

        with self._connect_sqlite() as conn:
            row = conn.execute(
                """
                SELECT id, temporal_cutoff_date, esm2_model, voc_holdout_auroc,
                       dms_holdout_auroc, leakage_audit_passed, metrics_json,
                       report_markdown, created_at
                FROM evaluation_reports
                ORDER BY created_at DESC
                LIMIT 1
                """
            ).fetchone()
            if not row:
                return None
            return {
                "id": row["id"],
                "temporal_cutoff_date": row["temporal_cutoff_date"],
                "esm2_model": row["esm2_model"],
                "voc_holdout_auroc": row["voc_holdout_auroc"],
                "dms_holdout_auroc": row["dms_holdout_auroc"],
                "leakage_audit_passed": bool(row["leakage_audit_passed"]),
                "metrics": json.loads(row["metrics_json"]),
                "report_markdown": row["report_markdown"],
                "created_at": row["created_at"],
            }

    def sync_all_reference_tables(self) -> dict[str, int]:
        """Idempotently populate datasets, tissue_expression, evidence_records, and evaluation_reports."""
        counts = {
            "datasets": self.sync_datasets_from_manifest(),
            "tissue_expression": self.sync_tissue_expression(),
            "evidence_records": self.sync_evidence_records(),
            "evaluation_reports": 0,
        }
        metrics_path = self.settings.ARTIFACTS_DIR / "evaluation_metrics.json"
        report_path = self.settings.EVAL_REPORT_PATH
        if metrics_path.exists() and report_path.exists():
            metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
            self.save_evaluation_report(metrics, report_path.read_text(encoding="utf-8"))
            counts["evaluation_reports"] = 1
        return counts

    # ------------------------------------------------------------------
    # Audit Logs
    # ------------------------------------------------------------------

    def record_audit(self, event_type: str, detail: dict[str, Any], actor: str = "system") -> str:
        audit_id = str(uuid.uuid4())
        now = datetime.now(UTC).isoformat()
        with self._connect_sqlite() as conn:
            conn.execute(
                "INSERT INTO audit_logs (id, event_type, actor, detail_json, created_at) VALUES (?, ?, ?, ?, ?)",
                (audit_id, event_type, actor, _json_dumps(detail), now),
            )
        self._supa_insert(
            "audit_logs",
            {
                "id": audit_id,
                "event_type": event_type,
                "actor": actor,
                "detail": detail,
                "created_at": now,
            },
        )
        return audit_id

    def list_pathogen_identifications(self, limit: int = 20) -> list[dict[str, Any]]:
        """Return saved pathogen identification runs from audit_logs (Supabase or SQLite)."""
        supa_rows = self._supa_select(
            "audit_logs",
            columns="id, event_type, actor, detail, created_at",
            filters={"event_type": "pathogen_identification_run"},
            order_col="created_at",
            desc=True,
            limit=limit,
        )
        if supa_rows is not None:
            raw_rows = supa_rows
        else:
            with self._connect_sqlite() as conn:
                rows = conn.execute(
                    """
                    SELECT id, event_type, actor, detail_json, created_at
                    FROM audit_logs
                    WHERE event_type = 'pathogen_identification_run'
                    ORDER BY created_at DESC
                    LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
                raw_rows = [
                    {
                        "id": r["id"],
                        "event_type": r["event_type"],
                        "actor": r["actor"],
                        "detail": json.loads(r["detail_json"]),
                        "created_at": r["created_at"],
                    }
                    for r in rows
                ]

        history: list[dict[str, Any]] = []
        for row in raw_rows:
            detail = row.get("detail") if isinstance(row.get("detail"), dict) else {}
            saved_result = detail.get("saved_result") if isinstance(detail.get("saved_result"), dict) else None
            matches = (saved_result or {}).get("matches") or []
            top_match_obj = matches[0] if matches else {}
            history.append(
                {
                    "id": row["id"],
                    "actor": row.get("actor") or "researcher",
                    "query_name": detail.get("query_name"),
                    "status": detail.get("status"),
                    "top_match": detail.get("top_match") or top_match_obj.get("name"),
                    "top_confidence": detail.get("top_confidence", top_match_obj.get("confidence")),
                    "trait_coverage": detail.get("trait_coverage", (saved_result or {}).get("trait_coverage")),
                    "traits_supplied": detail.get("traits_supplied") or [],
                    "input": detail.get("saved_input") if isinstance(detail.get("saved_input"), dict) else None,
                    "result": saved_result,
                    "created_at": row["created_at"],
                }
            )
        return history

    def list_audit_logs(self, limit: int = 50) -> list[dict[str, Any]]:
        supa_rows = self._supa_select(
            "audit_logs",
            columns="id, event_type, actor, detail, created_at",
            order_col="created_at",
            desc=True,
            limit=limit,
        )
        if supa_rows is not None:
            return supa_rows

        with self._connect_sqlite() as conn:
            rows = conn.execute(
                "SELECT id, event_type, actor, detail_json, created_at FROM audit_logs ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [
                {
                    "id": r["id"],
                    "event_type": r["event_type"],
                    "actor": r["actor"],
                    "detail": json.loads(r["detail_json"]),
                    "created_at": r["created_at"],
                }
                for r in rows
            ]

    # ------------------------------------------------------------------
    # Researcher Group Chat (Rooms & Messages)
    # ------------------------------------------------------------------

    @staticmethod
    def _normalize_chat_message_sqlite(row: sqlite3.Row) -> dict[str, Any]:
        raw_att = row["attachment_json"]
        raw_react = row["reactions_json"]
        return {
            "id": row["id"],
            "room_id": row["room_id"],
            "sender_id": row["sender_id"],
            "sender_name": row["sender_name"],
            "sender_role": row["sender_role"],
            "sender_org": row["sender_org"],
            "verified_auth": bool(row["verified_auth"]),
            "content": row["content"],
            "message_type": row["message_type"],
            "attachment": json.loads(raw_att) if raw_att else None,
            "reply_to_id": row["reply_to_id"],
            "reactions": json.loads(raw_react) if raw_react else {},
            "created_at": row["created_at"],
        }

    @staticmethod
    def _normalize_chat_message_supa(row: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": row["id"],
            "room_id": row["room_id"],
            "sender_id": row["sender_id"],
            "sender_name": row["sender_name"],
            "sender_role": row.get("sender_role") or "researcher",
            "sender_org": row.get("sender_org"),
            "verified_auth": bool(row.get("verified_auth")),
            "content": row["content"],
            "message_type": row.get("message_type") or "text",
            "attachment": row.get("attachment"),
            "reply_to_id": row.get("reply_to_id"),
            "reactions": row.get("reactions") or {},
            "created_at": row["created_at"],
        }

    def ensure_default_chat_rooms(self) -> None:
        from app.chat.ably_service import DEFAULT_CHAT_ROOMS

        now = datetime.now(UTC).isoformat()
        rows_supa: list[dict[str, Any]] = []
        with self._connect_sqlite() as conn:
            for room in DEFAULT_CHAT_ROOMS:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO chat_rooms (
                        id, name, topic, description, created_by, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        room["id"],
                        room["name"],
                        room["topic"],
                        room["description"],
                        "system",
                        now,
                    ),
                )
                rows_supa.append(
                    {
                        "id": room["id"],
                        "name": room["name"],
                        "topic": room["topic"],
                        "description": room["description"],
                        "created_by": "system",
                        "created_at": now,
                    }
                )
        if not self._chat_rooms_synced and rows_supa:
            self._supa_upsert("chat_rooms", rows_supa, on_conflict="id")
            self._chat_rooms_synced = True

    def create_chat_room(
        self,
        *,
        room_id: str,
        name: str,
        topic: str = "",
        description: str = "",
        created_by: str = "researcher",
    ) -> dict[str, Any]:
        self.ensure_default_chat_rooms()
        now = datetime.now(UTC).isoformat()
        with self._connect_sqlite() as conn:
            existing = conn.execute("SELECT * FROM chat_rooms WHERE id = ?", (room_id,)).fetchone()
            if existing:
                return dict(existing)
            conn.execute(
                """
                INSERT INTO chat_rooms (id, name, topic, description, created_by, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (room_id, name, topic, description, created_by, now),
            )
        row = {
            "id": room_id,
            "name": name,
            "topic": topic,
            "description": description,
            "created_by": created_by,
            "created_at": now,
        }
        self._supa_upsert("chat_rooms", row, on_conflict="id")
        return row

    def get_chat_room(self, room_id: str) -> dict[str, Any] | None:
        self.ensure_default_chat_rooms()
        supa_rows = self._supa_select("chat_rooms", filters={"id": room_id}, limit=1)
        if supa_rows:
            return supa_rows[0]
        with self._connect_sqlite() as conn:
            row = conn.execute(
                "SELECT id, name, topic, description, created_by, created_at FROM chat_rooms WHERE id = ?",
                (room_id,),
            ).fetchone()
            return dict(row) if row else None

    def list_chat_rooms(self) -> list[dict[str, Any]]:
        self.ensure_default_chat_rooms()
        supa_rooms = self._supa_select("chat_rooms", order_col="created_at", desc=False)
        if supa_rooms is not None and len(supa_rooms) > 0:
            rooms = [dict(r) for r in supa_rooms]
            recent_msgs = self._supa_select(
                "chat_messages",
                columns="room_id, sender_name, content, created_at",
                order_col="created_at",
                desc=True,
                limit=200,
            )
            if recent_msgs is not None:
                stats: dict[str, dict[str, Any]] = {}
                for msg in recent_msgs:
                    rid = msg["room_id"]
                    st = stats.setdefault(
                        rid,
                        {
                            "message_count": 0,
                            "last_message_at": msg["created_at"],
                            "last_sender_name": msg["sender_name"],
                            "last_message_preview": str(msg["content"])[:90],
                        },
                    )
                    st["message_count"] += 1
                for r in rooms:
                    st = stats.get(r["id"], {})
                    r["message_count"] = st.get("message_count", 0)
                    r["last_message_at"] = st.get("last_message_at")
                    r["last_sender_name"] = st.get("last_sender_name")
                    r["last_message_preview"] = st.get("last_message_preview")
                return rooms

        with self._connect_sqlite() as conn:
            rooms = [
                dict(r)
                for r in conn.execute(
                    "SELECT id, name, topic, description, created_by, created_at FROM chat_rooms ORDER BY created_at ASC"
                ).fetchall()
            ]
            counts = {
                r["room_id"]: r["cnt"]
                for r in conn.execute(
                    "SELECT room_id, COUNT(*) AS cnt FROM chat_messages GROUP BY room_id"
                ).fetchall()
            }
            latest_rows = conn.execute(
                """
                SELECT m.room_id, m.sender_name, m.content, m.created_at
                FROM chat_messages m
                INNER JOIN (
                    SELECT room_id, MAX(created_at) AS max_ts
                    FROM chat_messages
                    GROUP BY room_id
                ) latest ON m.room_id = latest.room_id AND m.created_at = latest.max_ts
                """
            ).fetchall()
            latest = {r["room_id"]: dict(r) for r in latest_rows}
            for r in rooms:
                last = latest.get(r["id"])
                r["message_count"] = counts.get(r["id"], 0)
                r["last_message_at"] = last["created_at"] if last else None
                r["last_sender_name"] = last["sender_name"] if last else None
                r["last_message_preview"] = str(last["content"])[:90] if last else None
            return rooms

    def list_chat_messages(self, room_id: str, *, limit: int = 80) -> list[dict[str, Any]]:
        self.ensure_default_chat_rooms()
        supa_rows = self._supa_select(
            "chat_messages",
            filters={"room_id": room_id},
            order_col="created_at",
            desc=True,
            limit=limit,
        )
        if supa_rows is not None:
            normalized = [self._normalize_chat_message_supa(r) for r in supa_rows]
            normalized.reverse()
            return normalized

        with self._connect_sqlite() as conn:
            rows = conn.execute(
                """
                SELECT id, room_id, sender_id, sender_name, sender_role, sender_org,
                       verified_auth, content, message_type, attachment_json,
                       reply_to_id, reactions_json, created_at
                FROM chat_messages
                WHERE room_id = ?
                ORDER BY created_at DESC
                LIMIT ?
                """,
                (room_id, limit),
            ).fetchall()
            items = [self._normalize_chat_message_sqlite(r) for r in rows]
            items.reverse()
            return items

    def save_chat_message(
        self,
        *,
        room_id: str,
        sender_id: str,
        sender_name: str,
        sender_role: str = "researcher",
        sender_org: str | None = None,
        verified_auth: bool = False,
        content: str,
        message_type: str = "text",
        attachment: dict[str, Any] | None = None,
        reply_to_id: str | None = None,
    ) -> dict[str, Any]:
        msg_id = str(uuid.uuid4())
        now = datetime.now(UTC).isoformat()
        reactions: dict[str, list[str]] = {}
        with self._connect_sqlite() as conn:
            conn.execute(
                """
                INSERT INTO chat_messages (
                    id, room_id, sender_id, sender_name, sender_role, sender_org,
                    verified_auth, content, message_type, attachment_json,
                    reply_to_id, reactions_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    msg_id,
                    room_id,
                    sender_id,
                    sender_name,
                    sender_role,
                    sender_org,
                    int(verified_auth),
                    content,
                    message_type,
                    _json_dumps(attachment) if attachment is not None else None,
                    reply_to_id,
                    _json_dumps(reactions),
                    now,
                ),
            )
        record = {
            "id": msg_id,
            "room_id": room_id,
            "sender_id": sender_id,
            "sender_name": sender_name,
            "sender_role": sender_role,
            "sender_org": sender_org,
            "verified_auth": verified_auth,
            "content": content,
            "message_type": message_type,
            "attachment": attachment,
            "reply_to_id": reply_to_id,
            "reactions": reactions,
            "created_at": now,
        }
        self._supa_insert("chat_messages", record)
        return record

    def toggle_chat_reaction(
        self,
        *,
        room_id: str,
        message_id: str,
        reaction: str,
        actor_id: str,
    ) -> dict[str, Any] | None:
        target: dict[str, Any] | None = None
        supa_rows = self._supa_select(
            "chat_messages",
            filters={"id": message_id, "room_id": room_id},
            limit=1,
        )
        if supa_rows:
            target = self._normalize_chat_message_supa(supa_rows[0])
        else:
            with self._connect_sqlite() as conn:
                row = conn.execute(
                    """
                    SELECT id, room_id, sender_id, sender_name, sender_role, sender_org,
                           verified_auth, content, message_type, attachment_json,
                           reply_to_id, reactions_json, created_at
                    FROM chat_messages
                    WHERE id = ? AND room_id = ?
                    """,
                    (message_id, room_id),
                ).fetchone()
                if row:
                    target = self._normalize_chat_message_sqlite(row)

        if target is None:
            return None

        reactions: dict[str, list[str]] = {
            str(k): list(v) for k, v in (target.get("reactions") or {}).items() if isinstance(v, list)
        }
        reactors = reactions.get(reaction, [])
        if actor_id in reactors:
            reactors = [r for r in reactors if r != actor_id]
        else:
            reactors.append(actor_id)
        if reactors:
            reactions[reaction] = reactors
        else:
            reactions.pop(reaction, None)

        with self._connect_sqlite() as conn:
            conn.execute(
                "UPDATE chat_messages SET reactions_json = ? WHERE id = ? AND room_id = ?",
                (_json_dumps(reactions), message_id, room_id),
            )
        target["reactions"] = reactions
        self._supa_upsert("chat_messages", target, on_conflict="id")
        return target


_repo_singleton: PersistenceRepository | None = None


def get_repository() -> PersistenceRepository:
    """Return cached repository singleton."""
    global _repo_singleton
    if _repo_singleton is None:
        _repo_singleton = PersistenceRepository()
    return _repo_singleton
