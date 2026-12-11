"""Check Supabase login tokens.

The browser signs in with Supabase Auth and sends us its access token (a JWT) on every request.
We check the token's signature here, so we know which user is calling without storing passwords.

Supabase signs tokens in one of two ways:
- New projects: an asymmetric key (ES256 / RS256). We fetch Supabase's public keys (JWKS).
- Older projects: a shared secret (HS256). Then SUPABASE_JWT_SECRET must be set.
"""
from __future__ import annotations

import jwt

from .config import settings

_jwks_client: jwt.PyJWKClient | None = None


class AuthError(Exception):
    pass


def _jwks() -> jwt.PyJWKClient:
    global _jwks_client
    if _jwks_client is None:
        if not settings.SUPABASE_URL:
            raise AuthError("SUPABASE_URL is not set on the server")
        _jwks_client = jwt.PyJWKClient(
            f"{settings.SUPABASE_URL}/auth/v1/.well-known/jwks.json", cache_keys=True, lifespan=3600
        )
    return _jwks_client


def verify_token(token: str) -> dict:
    """Return the token's claims if it is valid, otherwise raise AuthError."""
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError as exc:
        raise AuthError("Malformed token") from exc

    alg = header.get("alg")
    try:
        if alg == "HS256":
            if not settings.SUPABASE_JWT_SECRET:
                raise AuthError("This token uses the legacy secret, but SUPABASE_JWT_SECRET is not set")
            claims = jwt.decode(token, settings.SUPABASE_JWT_SECRET, algorithms=["HS256"],
                                audience="authenticated")
        elif alg in ("ES256", "RS256"):
            key = _jwks().get_signing_key_from_jwt(token)
            claims = jwt.decode(token, key.key, algorithms=[alg], audience="authenticated")
        else:
            raise AuthError(f"Unsupported token algorithm: {alg}")
    except jwt.ExpiredSignatureError as exc:
        raise AuthError("Your session expired. Please sign in again.") from exc
    except jwt.PyJWTError as exc:
        raise AuthError(f"Invalid token: {exc}") from exc

    if not claims.get("sub"):
        raise AuthError("Token has no user id")
    return claims
