"""Dual-mode persistence repository (local SQLite fallback + Supabase Postgres/Storage)."""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger("app.db.repository")


def _json_dumps(obj: Any) -> str:
    return json.dumps(obj, default=lambda o: o.item() if hasattr(o, "item") else str(o))


class PersistenceRepository:
    """Unified storage and database interface across SQLite and Supabase."""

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

    def _connect_sqlite(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.settings.LOCAL_SQLITE_PATH))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_sqlite(self) -> None:
        self.settings.ensure_directories()
        with self._connect_sqlite() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS analysis_jobs (
                    id TEXT PRIMARY KEY,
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
                CREATE TABLE IF NOT EXISTS audit_logs (
                    id TEXT PRIMARY KEY,
                    event_type TEXT NOT NULL,
                    actor TEXT NOT NULL,
                    detail_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )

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
            except Exception as exc:
                logger.warning("Supabase Storage upload failed, keeping local path: %s", exc)
        return str(local_dest)

    def save_analysis_job(self, payload: dict[str, Any]) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect_sqlite() as conn:
            conn.execute(
                """
                INSERT INTO analysis_jobs (
                    id, filename, storage_path, fasta_sha256,
                    record_count, threat_count, decoy_count, non_viable_count,
                    status, results_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload["job_id"],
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

        if self._supabase is not None:
            try:
                self._supabase.table("analysis_jobs").insert(
                    {
                        "id": payload["job_id"],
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
                    }
                ).execute()
            except Exception as exc:
                logger.warning("Supabase analysis_jobs insert warning: %s", exc)

        self.record_audit(
            event_type="fasta_analysis_completed",
            detail={
                "job_id": payload["job_id"],
                "filename": payload["filename"],
                "fasta_sha256": payload["fasta_sha256"],
                "summary": payload["summary"],
            },
        )

    def list_analysis_jobs(self, limit: int = 20) -> list[dict[str, Any]]:
        if self._supabase is not None:
            try:
                resp = (
                    self._supabase.table("analysis_jobs")
                    .select("id, filename, storage_path, fasta_sha256, record_count, threat_count, decoy_count, non_viable_count, status, created_at")
                    .order("created_at", desc=True)
                    .limit(limit)
                    .execute()
                )
                if resp.data is not None:
                    return resp.data
            except Exception as exc:
                logger.warning("Supabase list_analysis_jobs fallback to SQLite: %s", exc)

        with self._connect_sqlite() as conn:
            rows = conn.execute(
                """
                SELECT id, filename, storage_path, fasta_sha256, record_count,
                       threat_count, decoy_count, non_viable_count, status, created_at
                FROM analysis_jobs
                ORDER BY created_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]

    def get_analysis_job(self, job_id: str) -> dict[str, Any] | None:
        if self._supabase is not None:
            try:
                resp = self._supabase.table("analysis_jobs").select("results").eq("id", job_id).limit(1).execute()
                if resp.data:
                    return resp.data[0]["results"]
            except Exception as exc:
                logger.warning("Supabase get_analysis_job fallback to SQLite: %s", exc)

        with self._connect_sqlite() as conn:
            row = conn.execute("SELECT results_json FROM analysis_jobs WHERE id = ?", (job_id,)).fetchone()
            return json.loads(row["results_json"]) if row else None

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
        now = datetime.now(timezone.utc).isoformat()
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

        if self._supabase is not None:
            try:
                self._supabase.table("simulation_runs").insert(
                    {
                        "id": sim_id,
                        "job_id": job_id,
                        "pathogen_profile": pathogen_profile,
                        "parameters": parameters,
                        "dominant_organ": dominant_organ,
                        "total_systemic_auc": total_auc,
                        "organ_metrics": organ_metrics,
                        "created_at": now,
                    }
                ).execute()
            except Exception as exc:
                logger.warning("Supabase simulation_runs insert warning: %s", exc)

    def record_audit(self, event_type: str, detail: dict[str, Any], actor: str = "system") -> None:
        audit_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        with self._connect_sqlite() as conn:
            conn.execute(
                "INSERT INTO audit_logs (id, event_type, actor, detail_json, created_at) VALUES (?, ?, ?, ?, ?)",
                (audit_id, event_type, actor, _json_dumps(detail), now),
            )
        if self._supabase is not None:
            try:
                self._supabase.table("audit_logs").insert(
                    {
                        "id": audit_id,
                        "event_type": event_type,
                        "actor": actor,
                        "detail": detail,
                        "created_at": now,
                    }
                ).execute()
            except Exception:
                pass

    def list_audit_logs(self, limit: int = 50) -> list[dict[str, Any]]:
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


_repo_singleton: PersistenceRepository | None = None


def get_repository() -> PersistenceRepository:
    """Return cached repository singleton."""
    global _repo_singleton
    if _repo_singleton is None:
        _repo_singleton = PersistenceRepository()
    return _repo_singleton
