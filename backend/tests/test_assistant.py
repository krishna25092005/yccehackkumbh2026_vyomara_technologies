"""Tests for OPaS AI assistant endpoints, language mapping, and model fallback."""

from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from fastapi.testclient import TestClient

from app.ai import assistant as assistant_mod
from app.core.config import get_settings
from app.main import app

client = TestClient(app)


def test_assistant_status_lists_22_languages(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "OPENROUTER_API_KEY", "sk-or-v1-test-dummy-key")

    res = client.get("/api/v1/assistant/status")
    assert res.status_code == 200
    body = res.json()
    assert body["enabled"] is True
    assert len(body["languages"]) == 22
    codes = {lang["code"] for lang in body["languages"]}
    assert {"en", "hi", "mr", "ta", "bn", "te"}.issubset(codes)
    assert "sk-or-v1-test-dummy-key" not in str(body)


def test_assistant_unconfigured_returns_503(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "OPENROUTER_API_KEY", "")

    res = client.post(
        "/api/v1/assistant/ask",
        json={"question": "Why is lung peak load high?", "language": "en"},
    )
    assert res.status_code == 503
    assert "OPENROUTER_API_KEY" in res.json()["detail"]


def test_context_rendering_and_system_prompt_language_rule() -> None:
    rendered = assistant_mod._render_context(
        {"selected_organ": "lung", "ode_simulation": {"peak_loads": {"lung": 2.27, "cns": 0.08}}}
    )
    assert "selected organ: lung" in rendered
    assert "lung: 2.27" in rendered
    assert "cns: 0.08" in rendered

    prompt_hi = assistant_mod._build_system_prompt({"selected_organ": "nasal"}, "hi")
    assert "Hindi" in prompt_hi
    assert "SESSION" in prompt_hi
    assert "out of scope" in prompt_hi.lower()


def test_assistant_falls_back_after_429(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "OPENROUTER_API_KEY", "sk-or-v1-test-dummy-key")
    monkeypatch.setattr(settings, "OPENROUTER_MODELS", "model/rate-limited:free,model/ok:free")

    calls: list[str] = []

    async def fake_post(self, url, *, json=None, headers=None):
        calls.append(json["model"])
        if json["model"] == "model/rate-limited:free":
            return httpx.Response(429, json={"error": "rate limited"})
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": "Lung peak load is 2.27 due to higher tropism."}}]},
        )

    with patch.object(httpx.AsyncClient, "post", new=fake_post):
        reply = asyncio.run(
            assistant_mod.answer_question(
                question="Explain lung peak load",
                context={"ode_simulation": {"peak_loads": {"lung": 2.27}}},
                language="en",
            )
        )

    assert calls == ["model/rate-limited:free", "model/ok:free"]
    assert reply.model == "model/ok:free"
    assert "2.27" in reply.answer
