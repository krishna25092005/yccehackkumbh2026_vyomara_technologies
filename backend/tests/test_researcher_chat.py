"""Tests for Ably TokenRequest signing and multi-researcher group chat endpoints."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from app.api import v1 as v1_mod
from app.core import auth as auth_mod
from app.core.config import get_settings
from app.db.repository import PersistenceRepository
from app.main import app

client = TestClient(app)


@pytest.fixture()
def isolated_chat_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Isolate repository SQLite DB and mock Ably network publish for deterministic tests."""
    settings = get_settings()
    monkeypatch.setattr(settings, "ABLY_API_KEY", "testApp.testKey:testSecretValue123456")
    monkeypatch.setattr(settings, "ABLY_CHANNEL_PREFIX", "pathoscope:researchers")
    monkeypatch.setattr(settings, "LOCAL_SQLITE_PATH", tmp_path / "chat_test.db")
    monkeypatch.setattr(settings, "DB_MODE", "sqlite")

    repo = PersistenceRepository()
    monkeypatch.setattr(v1_mod, "get_repository", lambda: repo)
    monkeypatch.setattr(auth_mod, "get_repository", lambda: repo)

    published_events: list[dict] = []

    async def fake_publish(*, room_id: str | None, event_name: str, data: dict, lobby: bool = False) -> bool:
        published_events.append(
            {"room_id": room_id, "event_name": event_name, "data": data, "lobby": lobby}
        )
        return True

    monkeypatch.setattr(v1_mod, "publish_chat_event", fake_publish)
    return published_events


def test_ably_status_and_token_signing(isolated_chat_env: list[dict], monkeypatch: pytest.MonkeyPatch) -> None:
    r_status = client.get("/api/v1/chat/status")
    assert r_status.status_code == 200
    status_body = r_status.json()
    assert status_body["enabled"] is True
    assert status_body["key_id"] == "testApp.testKey"
    assert "testSecretValue123456" not in str(status_body)

    r_tok = client.post("/api/v1/chat/token", json={"client_id": "researcher-alpha"})
    assert r_tok.status_code == 200
    tok = r_tok.json()
    assert tok["keyName"] == "testApp.testKey"
    assert tok["clientId"] == "researcher-alpha"
    assert tok.get("mac")
    assert "pathoscope:researchers:*" in tok["capability"]

    # Missing ABLY_API_KEY returns 503
    settings = get_settings()
    monkeypatch.setattr(settings, "ABLY_API_KEY", "")
    r_disabled = client.post("/api/v1/chat/token", json={"client_id": "researcher-alpha"})
    assert r_disabled.status_code == 503


def test_multi_researcher_rooms_messages_attachments_and_reactions(isolated_chat_env: list[dict]) -> None:
    # Seeded default rooms
    r_rooms = client.get("/api/v1/chat/rooms")
    assert r_rooms.status_code == 200
    rooms = r_rooms.json()["rooms"]
    room_ids = {r["id"] for r in rooms}
    assert {"general-surveillance", "sequence-triage", "ode-tropism-lab", "targets-bionemo"} <= room_ids

    # Create custom room and verify lobby publish
    r_create = client.post(
        "/api/v1/chat/rooms",
        json={
            "name": "Omicron XBB Review",
            "topic": "RBD 486/490 escape cluster",
            "description": "Cross-lab discussion for XBB lineage isolates",
            "created_by": "Dr. Ananya",
        },
    )
    assert r_create.status_code == 200
    new_room = r_create.json()
    assert new_room["id"] == "omicron-xbb-review"
    assert new_room["ably_channel"] == "pathoscope:researchers:omicron-xbb-review"
    assert any(ev["lobby"] and ev["event_name"] == "room_created" for ev in isolated_chat_env)

    # Researcher 1 posts a finding with attached FASTA job
    r_m1 = client.post(
        "/api/v1/chat/rooms/omicron-xbb-review/messages",
        json={
            "sender_id": "res-1",
            "sender_name": "Dr. Ananya",
            "sender_role": "Virologist",
            "sender_org": "YCCE BioLab",
            "message_type": "finding",
            "content": "Flagging N501Y + E484K isolate in blind FASTA batch.",
            "attachment": {
                "kind": "fasta_job",
                "ref_id": "job-123",
                "title": "FASTA Job: sample_blind_test.fasta",
                "subtitle": "3 threats · 3 decoys",
                "route": "/app/sequences",
            },
        },
    )
    assert r_m1.status_code == 200
    m1 = r_m1.json()["message"]
    assert r_m1.json()["realtime_published"] is True
    assert m1["message_type"] == "finding"
    assert m1["attachment"]["ref_id"] == "job-123"
    assert m1["verified_auth"] is False

    # Researcher 2 replies to Researcher 1
    r_m2 = client.post(
        "/api/v1/chat/rooms/omicron-xbb-review/messages",
        json={
            "sender_id": "res-2",
            "sender_name": "Dr. Aarav",
            "sender_role": "Structural Biologist",
            "reply_to_id": m1["id"],
            "content": "Confirmed in 6M0J DiffDock pocket — HR1 961-975 remains conserved.",
        },
    )
    assert r_m2.status_code == 200
    m2 = r_m2.json()["message"]
    assert m2["reply_to_id"] == m1["id"]

    # Researcher 2 reacts to Researcher 1's message and toggles off
    r_rx1 = client.post(
        f"/api/v1/chat/rooms/omicron-xbb-review/messages/{m1['id']}/reactions",
        json={"reaction": "verify", "actor_id": "res-2"},
    )
    assert r_rx1.status_code == 200
    assert r_rx1.json()["message"]["reactions"]["verify"] == ["res-2"]

    r_rx2 = client.post(
        f"/api/v1/chat/rooms/omicron-xbb-review/messages/{m1['id']}/reactions",
        json={"reaction": "verify", "actor_id": "res-2"},
    )
    assert r_rx2.status_code == 200
    assert "verify" not in r_rx2.json()["message"]["reactions"]

    # History returns chronological messages
    r_hist = client.get("/api/v1/chat/rooms/omicron-xbb-review/messages")
    assert r_hist.status_code == 200
    hist = r_hist.json()
    assert hist["count"] == 2
    assert [msg["id"] for msg in hist["messages"]] == [m1["id"], m2["id"]]


def test_chat_uses_verified_supabase_jwt_identity(
    isolated_chat_env: list[dict],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    priv_key = ec.generate_private_key(ec.SECP256R1())
    pub_key = priv_key.public_key()
    user_id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
    now = datetime.now(UTC)
    token = jwt.encode(
        {
            "sub": user_id,
            "email": "lead@vyomara.org",
            "role": "authenticated",
            "aud": "authenticated",
            "user_metadata": {"full_name": "Dr. Priya Lead", "organization": "Vyomara"},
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
    monkeypatch.setattr(settings, "AUTH_REQUIRED", True)

    # Unauthenticated request rejected when AUTH_REQUIRED=true
    r_unauth = client.get("/api/v1/chat/rooms")
    assert r_unauth.status_code == 401

    # Token minting binds clientId to verified JWT sub
    r_tok = client.post(
        "/api/v1/chat/token",
        json={"client_id": "spoofed-id"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r_tok.status_code == 200
    assert r_tok.json()["clientId"] == user_id

    # Posted message carries verified_auth=True and ignores spoofed sender_id
    r_msg = client.post(
        "/api/v1/chat/rooms/general-surveillance/messages",
        json={"sender_id": "spoofed", "sender_name": "Spoofer", "content": "Verified JWT check."},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r_msg.status_code == 200
    msg = r_msg.json()["message"]
    assert msg["verified_auth"] is True
    assert msg["sender_id"] == user_id
    assert msg["sender_name"] == "Dr. Priya Lead"
