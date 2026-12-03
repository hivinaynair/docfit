"""
Local check of the render service logic without Modal:
  python3 -I render-service/test_local.py samples/templates/ht06_placeholders.docx ...
Runs the same OIDC check (against a local test key) and batch conversion the endpoint uses.
"""

import base64
import json
import os
import sys
import time

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from auth import AUDIENCE, ISSUER, verify_vercel_oidc  # noqa: E402
from convert import RenderError, convert_batch  # noqa: E402

paths = sys.argv[1:] or ["samples/templates/ht06_placeholders.docx", "samples/templates/ht07_mixed_marathi.docx"]

# --- OIDC check, with a local key standing in for Vercel's JWKS ---
vercel_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
other_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(vercel_key.public_key()))
jwk.update(kid="test-key", alg="RS256", use="sig")


class FakeJwks:
    def get_signing_key_from_jwt(self, token):
        if jwt.get_unverified_header(token).get("kid") != "test-key":
            raise jwt.PyJWKClientError("Unknown key")
        return jwt.PyJWK(jwk)


def token(key=vercel_key, kid="test-key", **over):
    now = int(time.time())
    claims = {
        "iss": ISSUER,
        "aud": AUDIENCE,
        "sub": "owner:vinaynair-projects:project:docfit:environment:production",
        "owner": "vinaynair-projects",
        "project": "docfit",
        "environment": "production",
        "iat": now,
        "nbf": now,
        "exp": now + 3600,
    }
    claims.update(over)
    claims = {k: v for k, v in claims.items() if v is not None}
    return "Bearer " + jwt.encode(claims, key, algorithm="RS256", headers={"kid": kid})


preview = "owner:vinaynair-projects:project:docfit:environment:preview"
cases = [
    ("no header", None, False),
    ("not bearer", "Basic abc", False),
    ("garbage", "Bearer not.a.jwt", False),
    ("production", token(), True),
    ("preview", token(sub=preview, environment="preview"), True),
    ("development", token(sub="owner:vinaynair-projects:project:docfit:environment:development", environment="development"), False),
    ("other project", token(sub="owner:vinaynair-projects:project:other:environment:production", project="other"), False),
    ("other team", token(sub="owner:evil:project:docfit:environment:production", owner="evil"), False),
    ("wrong issuer", token(iss="https://oidc.vercel.com/evil"), False),
    ("global issuer", token(iss="https://oidc.vercel.com"), False),
    ("wrong audience", token(aud="https://vercel.com/evil"), False),
    ("expired", token(exp=int(time.time()) - 120), False),
    ("no expiry", token(exp=None), False),
    ("wrong signing key", token(key=other_key), False),
    ("unknown key id", token(kid="nope"), False),
    ("claims disagree with sub", token(project="other"), False),
]
for name, header, ok in cases:
    try:
        verify_vercel_oidc(header, keys=FakeJwks())
        assert ok, f"{name}: should be rejected"
    except RenderError as e:
        assert not ok and e.status == 401, (name, e.status, e.message)
print(f"OIDC checks: {len(cases)} cases ok")

files = [(os.path.basename(p), open(p, "rb").read()) for p in paths]
t = time.time()
results = convert_batch(files)
print(f"converted {len(results)} files in one soffice call in {time.time() - t:.1f}s")
for r in results:
    pdf = base64.b64decode(r["pdf"])
    assert pdf.startswith(b"%PDF"), r["name"]
    print(f"  {r['name']}: {r['pageCount']} page(s), {len(pdf)} bytes")

try:
    convert_batch([("bad.docx", b"not a zip")])
    raise SystemExit("bad file should fail")
except RenderError as e:
    assert e.status == 400
print("bad input rejected: ok")
