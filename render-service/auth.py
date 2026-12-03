"""
Who may call the render service: only Docfit's own Vercel functions.

Vercel gives every function a short-lived OIDC token (a JWT signed by Vercel).
The app sends it as `Authorization: Bearer <token>`; we check it against
Vercel's public keys. No shared password exists anywhere.

Token format (team issuer mode), from https://vercel.com/docs/oidc/reference:
  iss  https://oidc.vercel.com/<team>
  aud  https://vercel.com/<team>
  sub  owner:<team>:project:<project>:environment:<production|preview|development>
"""

from __future__ import annotations

import jwt

from convert import RenderError

# Plain config, not secrets. Change these if the Vercel team or project is renamed.
VERCEL_TEAM_SLUG = "vinaynair-projects"
VERCEL_PROJECT_NAME = "docfit"
ALLOWED_ENVIRONMENTS = ("production", "preview")

ISSUER = f"https://oidc.vercel.com/{VERCEL_TEAM_SLUG}"
AUDIENCE = f"https://vercel.com/{VERCEL_TEAM_SLUG}"
JWKS_URL = f"{ISSUER}/.well-known/jwks"
SUBJECT_PREFIX = f"owner:{VERCEL_TEAM_SLUG}:project:{VERCEL_PROJECT_NAME}:environment:"

_jwks_client: jwt.PyJWKClient | None = None


def jwks_client() -> jwt.PyJWKClient:
    """Vercel's signing keys, fetched once and cached (refetched for an unknown key id)."""
    global _jwks_client
    if _jwks_client is None:
        _jwks_client = jwt.PyJWKClient(JWKS_URL, cache_jwk_set=True, lifespan=3600, cache_keys=True, timeout=10)
    return _jwks_client


def verify_vercel_oidc(authorization: str | None, keys=None) -> dict:
    """Return the token's claims, or raise RenderError(401). `keys` is for tests."""
    if not authorization or not authorization.startswith("Bearer "):
        raise RenderError(401, "Missing bearer token")
    token = authorization[len("Bearer ") :].strip()
    try:
        signing_key = (keys or jwks_client()).get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            audience=AUDIENCE,
            issuer=ISSUER,
            leeway=30,
            options={"require": ["exp", "iat", "iss", "aud", "sub"]},
        )
    except jwt.PyJWKClientConnectionError as e:
        raise RenderError(503, "Couldn't fetch Vercel's signing keys") from e
    except jwt.PyJWTError as e:
        raise RenderError(401, "Invalid token") from e

    sub = claims.get("sub", "")
    environment = sub[len(SUBJECT_PREFIX) :] if sub.startswith(SUBJECT_PREFIX) else None
    if environment not in ALLOWED_ENVIRONMENTS:
        raise RenderError(401, "Token is not for this project")
    # The separate claims must agree with the subject.
    if (
        claims.get("owner", VERCEL_TEAM_SLUG) != VERCEL_TEAM_SLUG
        or claims.get("project", VERCEL_PROJECT_NAME) != VERCEL_PROJECT_NAME
        or claims.get("environment", environment) != environment
    ):
        raise RenderError(401, "Token is not for this project")
    return claims
