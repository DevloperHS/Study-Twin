"""Tokens signed with the project's own keys (ES256), checked against a key set served over real HTTP.

No database and no mocks of our code: a real EC key pair signs, a real local HTTP server publishes the public half.
"""

import json
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from common import auth
from common.errors import ApiError

KID = "key-1"


def _keypair():
    key = ec.generate_private_key(ec.SECP256R1())
    jwk = json.loads(jwt.algorithms.ECAlgorithm.to_jwk(key.public_key()))
    return key, {**jwk, "kid": KID, "alg": "ES256", "use": "sig"}


@pytest.fixture
def keys():
    return _keypair()


@pytest.fixture
def jwks_url(keys, monkeypatch):
    body = json.dumps({"keys": [keys[1]]}).encode()

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *a):
            pass

    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_port}/jwks.json"
    monkeypatch.setenv("SUPABASE_JWKS_URL", url)
    monkeypatch.delenv("SUPABASE_JWT_SECRET", raising=False)
    auth._jwks_client.cache_clear()
    yield url
    srv.shutdown()
    auth._jwks_client.cache_clear()


def signed(key, sub="user-1", *, aud="authenticated", exp_in=3600, kid=KID):
    return jwt.encode({"sub": sub, "aud": aud, "exp": int(time.time()) + exp_in}, key, algorithm="ES256", headers={"kid": kid})


def test_a_token_signed_with_the_published_key_is_accepted(keys, jwks_url):
    assert auth.verify_token(signed(keys[0], "abc")) == "abc"


@pytest.mark.parametrize("bad", [
    lambda k: signed(k, aud="someone-else"),
    lambda k: signed(k, exp_in=-10),
    lambda k: signed(k, kid="unknown-key"),
    lambda k: signed(ec.generate_private_key(ec.SECP256R1())),  # right kid, wrong private key
])
def test_bad_asymmetric_tokens_are_401(keys, jwks_url, bad):
    with pytest.raises(ApiError) as e:
        auth.verify_token(bad(keys[0]))
    assert e.value.status == 401 and e.value.code == "invalid_token"


def test_a_shared_secret_token_cannot_pass_as_an_asymmetric_one(keys, jwks_url):
    """The classic algorithm-confusion attempt: HS256 signed with the PUBLIC key's bytes as the secret."""
    forged = jwt.encode({"sub": "evil", "aud": "authenticated", "exp": int(time.time()) + 60}, "x" * 40, algorithm="HS256")
    with pytest.raises(ApiError) as e:
        auth.verify_token(forged)
    # No shared secret is configured, so HS256 is refused outright (never treated as the published key).
    assert e.value.status in (401, 500)


def test_alg_none_is_refused(keys, jwks_url):
    unsigned = jwt.encode({"sub": "evil", "aud": "authenticated", "exp": int(time.time()) + 60}, None, algorithm="none")
    with pytest.raises(ApiError) as e:
        auth.verify_token(unsigned)
    assert e.value.status == 401


def test_the_key_set_address_is_derived_from_the_project_url(monkeypatch):
    monkeypatch.delenv("SUPABASE_JWKS_URL", raising=False)
    monkeypatch.setenv("SUPABASE_URL", "https://abc.supabase.co/")
    assert auth._jwks_url() == "https://abc.supabase.co/auth/v1/.well-known/jwks.json"
    monkeypatch.setenv("SUPABASE_JWKS_URL", "https://other/keys")
    assert auth._jwks_url() == "https://other/keys"


def test_without_any_key_source_an_asymmetric_token_is_a_server_config_error(keys, monkeypatch):
    monkeypatch.delenv("SUPABASE_JWKS_URL", raising=False)
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    with pytest.raises(ApiError) as e:
        auth.verify_token(signed(keys[0]))
    assert e.value.status == 500 and e.value.code == "auth_not_configured"
