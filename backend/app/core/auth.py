"""Supabase JWKS (ES256/RS256) JWT verification and optional user context dependencies."""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache
from typing import Annotated, Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import get_settings
from app.core.logging import get_logger
from app.db.repository import get_repository

logger = get_logger("app.core.auth")
_bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedUser:
    """Verified Supabase Auth user identity extracted from a Bearer JWT."""

    user_id: str
    email: str | None = None
    role: str = "researcher"
    full_name: str | None = None
    organization: str | None = None
    raw_claims: dict[str, Any] = field(default_factory=dict)


#: Clock drift tolerated when checking a token's time claims, in seconds.
LEEWAY_SECONDS = 60


@lru_cache(maxsize=4)
def _get_jwk_client(jwks_url: str) -> jwt.PyJWKClient:
    """Return a cached PyJWKClient that caches signing keys in memory."""
    return jwt.PyJWKClient(jwks_url, cache_keys=True, lifespan=3600)


def verify_supabase_jwt(token: str) -> AuthenticatedUser:
    """Verify a Supabase JWT signature via JWKS and extract user identity."""
    settings = get_settings()
    jwks_url = settings.effective_jwks_url
    if not jwks_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase JWKS URL is not configured; cannot verify Bearer token.",
        )

    try:
        signing_key = _get_jwk_client(jwks_url).get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256", "RS256"],
            options={"verify_aud": False},
            # Tolerate a little clock drift between this host and the auth
            # provider. Without it a token minted a fraction of a second ago
            # is rejected as "not yet valid (iat)", which looks to the user
            # like a wrong password on a perfectly good sign-in.
            leeway=LEEWAY_SECONDS,
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token has expired.") from exc
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=f"Invalid JWT token: {exc}") from exc

    aud = claims.get("aud")
    if aud is not None and aud not in ("authenticated", settings.SUPABASE_ANON_KEY):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token audience.")

    sub = claims.get("sub")
    if not sub or not isinstance(sub, str):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token missing valid 'sub' claim.")

    meta = claims.get("user_metadata") if isinstance(claims.get("user_metadata"), dict) else {}
    return AuthenticatedUser(
        user_id=sub,
        email=claims.get("email"),
        role=str(claims.get("role") or "researcher"),
        full_name=meta.get("full_name") or meta.get("name"),
        organization=meta.get("organization"),
        raw_claims=claims,
    )


def get_optional_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
) -> AuthenticatedUser | None:
    """Verify Bearer JWT if provided; enforce presence only when AUTH_REQUIRED=true."""
    settings = get_settings()
    if credentials is None or not credentials.credentials:
        if settings.AUTH_REQUIRED:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required (missing Bearer token).",
            )
        return None

    user = verify_supabase_jwt(credentials.credentials)
    try:
        get_repository().upsert_profile(
            user_id=user.user_id,
            email=user.email,
            full_name=user.full_name,
            organization=user.organization,
            role=user.role,
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("Profile upsert failed for user %s: %s", user.user_id, exc)
    return user


def require_authenticated_user(
    user: Annotated[AuthenticatedUser | None, Depends(get_optional_user)],
) -> AuthenticatedUser:
    """Require an authenticated Supabase JWT user regardless of AUTH_REQUIRED setting."""
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Bearer token is required for this endpoint.",
        )
    return user
