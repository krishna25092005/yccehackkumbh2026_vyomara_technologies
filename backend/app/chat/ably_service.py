"""Ably Realtime token signing and server-side channel publishing for Researcher Group Chat."""

from __future__ import annotations

import re
from typing import Any

from ably import AblyException, AblyRest

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger("app.chat.ably_service")

_ROOM_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,48}$")

DEFAULT_CHAT_ROOMS: tuple[dict[str, str], ...] = (
    {
        "id": "general-surveillance",
        "name": "General Surveillance",
        "topic": "Cross-Lab Outbreak Triage & Briefings",
        "description": "Coordinate multi-lab findings, blind FASTA escalations, and real-time surveillance updates.",
    },
    {
        "id": "sequence-triage",
        "name": "Sequence & Decoy Triage",
        "topic": "SARS-CoV-2 · Influenza · Nipah · Lassa · NDARO AMR",
        "description": "Discuss aligned isolate calls, synonymous decoy checks, and pre-cutoff ESM2 escape scores.",
    },
    {
        "id": "ode-tropism-lab",
        "name": "ODE & Organ Tropism",
        "topic": "HPA/GTEx Receptor Maps & 5-Organ RK45",
        "description": "Compare organ tropism shifts, neutralization thresholds, and within-host what-if trajectories.",
    },
    {
        "id": "targets-bionemo",
        "name": "3D Targets & BioNeMo",
        "topic": "6M0J / 6VXX Conserved Epitopes · DiffDock · GenMol",
        "description": "Review conserved low-escape motifs, orthogonal cocktails, and BioNeMo docking poses.",
    },
)


class AblyDisabledError(RuntimeError):
    """Raised when Ably chat is requested without an ABLY_API_KEY configured."""


class AblyServiceError(RuntimeError):
    """Raised when Ably token signing or publishing fails."""


def normalize_room_id(raw: str) -> str:
    """Slugify a room name or validate an existing room ID."""
    cleaned = re.sub(r"[^a-z0-9_-]+", "-", raw.strip().lower()).strip("-_")
    if not cleaned or not _ROOM_SLUG_RE.match(cleaned):
        raise ValueError(
            "Room ID must be 2-49 characters of lowercase letters, numbers, hyphens, or underscores."
        )
    return cleaned


def channel_name_for_room(room_id: str) -> str:
    """Return the canonical Ably channel name for a researcher chat room."""
    clean_id = normalize_room_id(room_id)
    settings = get_settings()
    return f"{settings.ABLY_CHANNEL_PREFIX}:{clean_id}"


def lobby_channel_name() -> str:
    """Return the shared lobby channel name for room announcements."""
    settings = get_settings()
    return f"{settings.ABLY_CHANNEL_PREFIX}:__lobby__"


def get_ably_status() -> dict[str, Any]:
    """Return non-secret Ably configuration status for frontend readiness checks."""
    settings = get_settings()
    key_id = settings.ABLY_API_KEY.split(":", 1)[0].strip() if settings.is_ably_configured else None
    return {
        "enabled": settings.is_ably_configured,
        "channel_prefix": settings.ABLY_CHANNEL_PREFIX,
        "key_id": key_id,
        "token_ttl_seconds": settings.ABLY_TOKEN_TTL_SECONDS,
        "auth_required": settings.AUTH_REQUIRED,
    }


def _sanitize_client_id(raw_client_id: str | None) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._:@-]", "-", (raw_client_id or "").strip())
    cleaned = cleaned.strip("-")
    if not cleaned or cleaned == "*":
        raise ValueError("A non-empty, non-wildcard client_id is required for Ably authentication.")
    return cleaned[:128]


async def create_ably_token_request(*, client_id: str) -> dict[str, Any]:
    """Create a signed Ably TokenRequest scoped to researcher chat channels."""
    settings = get_settings()
    if not settings.is_ably_configured:
        raise AblyDisabledError("ABLY_API_KEY is not configured on the backend.")

    safe_client_id = _sanitize_client_id(client_id)
    capability = {
        f"{settings.ABLY_CHANNEL_PREFIX}:*": ["publish", "subscribe", "presence", "history"],
    }
    ttl_ms = max(60, int(settings.ABLY_TOKEN_TTL_SECONDS)) * 1000

    try:
        async with AblyRest(settings.ABLY_API_KEY) as client:
            token_req = await client.auth.create_token_request(
                {
                    "client_id": safe_client_id,
                    "ttl": ttl_ms,
                    "capability": capability,
                },
                query_time=False,
            )
            return token_req.to_dict()
    except AblyException as exc:
        raise AblyServiceError(f"Failed to sign Ably TokenRequest: {exc}") from exc


async def publish_chat_event(
    *,
    room_id: str | None,
    event_name: str,
    data: dict[str, Any],
    lobby: bool = False,
) -> bool:
    """Publish a chat event to Ably REST so all connected researchers receive it immediately."""
    settings = get_settings()
    if not settings.is_ably_configured:
        return False

    channel = lobby_channel_name() if lobby else channel_name_for_room(room_id or "general-surveillance")
    try:
        async with AblyRest(
            settings.ABLY_API_KEY,
            http_open_timeout=8.0,
            http_request_timeout=8.0,
        ) as client:
            await client.channels.get(channel).publish(event_name, data)
        return True
    except Exception as exc:  # noqa: BLE001
        logger.warning("Ably publish failed on channel %s (%s): %s", channel, event_name, exc)
        return False
