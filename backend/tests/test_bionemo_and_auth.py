"""Tests for optional NVIDIA BioNeMo NIM endpoints, Supabase JWKS auth, and SQLite repository."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import MagicMock

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from app.bionemo.nim_client import extract_pdb_atom_block
from app.core import auth as auth_mod
from app.core.config import get_settings
from app.main import app

client = TestClient(app)


def test_bionemo_status_and_pdb_slice() -> None:
    r = client.get("/api/v1/bionemo/status")
    assert r.status_code == 200
    body = r.json()
    assert "docking_enabled" in body
    assert "genmol_enabled" in body
    assert "6M0J" in body["supported_pdb_targets"]

    atoms, chain, count = extract_pdb_atom_block("6M0J", site_start=417, site_end=505)
    assert chain == "E"
    assert count > 100
    assert atoms.startswith("ATOM  ")


def test_bionemo_diffdock_and_genmol_mocked(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "NVIDIA_API_KEY", "nvapi-test-key")
    monkeypatch.setattr(settings, "ENABLE_BIONEMO_DOCKING", True)
    monkeypatch.setattr(settings, "ENABLE_BIONEMO_GENMOL", True)

    def fake_post(endpoint_path: str, payload: dict) -> dict:
        if "diffdock" in endpoint_path:
            assert "ATOM  " in payload["protein"]
            return {
                "status": "success",
                "details": "mocked",
                "ligand_positions": ["SDF_LOW", "SDF_BEST"],
                "position_confidence": [-2.5, -0.4],
            }
        return {
            "status": "success",
            "molecules": [
                {"smiles": "CCO", "score": 0.41},
                {"smiles": "c1ccccc1", "score": 0.89},
            ],
        }

    monkeypatch.setattr("app.bionemo.nim_client._post_nim", fake_post)

    r_dock = client.post(
        "/api/v1/bionemo/diffdock",
        json={"pdb_id": "6M0J", "site_start": 417, "site_end": 505, "ligand_preset": "nirmatrelvir", "num_poses": 2},
    )
    assert r_dock.status_code == 200
    d_body = r_dock.json()
    assert d_body["pose_count"] == 2
    assert d_body["best_confidence"] == -0.4
    assert d_body["poses"][0]["ligand_sdf"] == "SDF_BEST"

    r_gen = client.post(
        "/api/v1/bionemo/genmol",
        json={"smiles": "C124CN3C1.S3(=O)(=O)CC.C4C#N.[*{10-15}]", "num_molecules": 2},
    )
    assert r_gen.status_code == 200
    g_body = r_gen.json()
    assert g_body["molecule_count"] == 2
    assert g_body["molecules"][0]["score"] == 0.89


def test_bionemo_disabled_returns_503(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "ENABLE_BIONEMO_GENMOL", False)
    r = client.post(
        "/api/v1/bionemo/genmol",
        json={"smiles": "C124CN3C1.[*{10-15}]", "num_molecules": 2},
    )
    assert r.status_code == 503


def test_supabase_jwks_jwt_verification_and_user_scoping(monkeypatch: pytest.MonkeyPatch) -> None:
    # Anonymous access to /auth/me must fail with 401
    r_anon = client.get("/api/v1/auth/me")
    assert r_anon.status_code == 401

    # Generate an ephemeral EC P-256 keypair matching Supabase's ES256 JWKS setup
    priv_key = ec.generate_private_key(ec.SECP256R1())
    pub_key = priv_key.public_key()
    user_id = "11111111-2222-3333-4444-555555555555"
    now = datetime.now(UTC)
    token = jwt.encode(
        {
            "sub": user_id,
            "email": "researcher@pathoscope.test",
            "role": "authenticated",
            "aud": "authenticated",
            "user_metadata": {"full_name": "Dr. Test Researcher"},
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=15)).timestamp()),
        },
        priv_key,
        algorithm="ES256",
        headers={"kid": "test-es256-kid"},
    )

    mock_jwk_client = MagicMock()
    mock_jwk_client.get_signing_key_from_jwt.return_value = SimpleNamespace(key=pub_key)
    monkeypatch.setattr(auth_mod, "_get_jwk_client", lambda _url: mock_jwk_client)

    settings = get_settings()
    monkeypatch.setattr(settings, "SUPABASE_JWKS_URL", "https://example.supabase.co/auth/v1/.well-known/jwks.json")

    r_me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r_me.status_code == 200
    me_body = r_me.json()
    assert me_body["user_id"] == user_id
    assert me_body["email"] == "researcher@pathoscope.test"

    # Invalid token fails with 401
    r_bad = client.get("/api/v1/auth/me", headers={"Authorization": "Bearer invalid.jwt.token"})
    assert r_bad.status_code == 401

    # Enforce AUTH_REQUIRED=true blocks anonymous protected routes
    monkeypatch.setattr(settings, "AUTH_REQUIRED", True)
    r_req = client.get("/api/v1/sequences/jobs")
    assert r_req.status_code == 401

    # Authenticated user can list their own jobs
    r_auth_jobs = client.get(
        "/api/v1/sequences/jobs?mine_only=true",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r_auth_jobs.status_code == 200
    assert isinstance(json.loads(r_auth_jobs.text)["jobs"], list)
