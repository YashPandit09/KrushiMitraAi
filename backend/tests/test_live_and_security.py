from __future__ import annotations

from unittest.mock import MagicMock

from backend.app.config import Settings
from backend.app.security import client_ip

SECRET = "fake-test-value-not-a-real-key"  # noqa: S105  gitleaks:allow


def test_security_headers_on_api(client):
    r = client.get("/api/health")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    csp = r.headers["content-security-policy"]
    assert "default-src 'self'" in csp and "frame-ancestors 'none'" in csp
    assert "cdn.jsdelivr.net" not in csp
    assert "strict-transport-security" not in r.headers  # only sent over HTTPS


def test_docs_get_their_own_csp(client):
    r = client.get("/api/docs")
    assert r.status_code == 200
    assert "cdn.jsdelivr.net" in r.headers["content-security-policy"]


def test_hsts_over_https(client):
    r = client.get("https://testserver/api/health")
    assert r.headers["strict-transport-security"].startswith("max-age=")


def test_hsts_sent_when_trusted_proxy_and_https_proto(client_factory):
    """With TRUSTED_PROXY_HOPS > 0, rightmost X-Forwarded-Proto=https triggers HSTS."""
    with client_factory(trusted_proxy_hops=1) as c:
        r = c.get("/api/health", headers={"x-forwarded-proto": "https"})
        assert r.headers["strict-transport-security"].startswith("max-age=")


def test_hsts_not_sent_when_proxy_proto_http(client_factory):
    """With TRUSTED_PROXY_HOPS > 0, X-Forwarded-Proto=http must not trigger HSTS."""
    with client_factory(trusted_proxy_hops=1) as c:
        r = c.get("/api/health", headers={"x-forwarded-proto": "http"})
        assert "strict-transport-security" not in r.headers


def test_hsts_ignores_xff_proto_when_hops_zero(client_factory):
    """With hops=0, X-Forwarded-Proto is ignored even if it says https."""
    with client_factory(trusted_proxy_hops=0) as c:
        r = c.get("/api/health", headers={"x-forwarded-proto": "https"})
        assert "strict-transport-security" not in r.headers


def test_hsts_not_sent_when_hops_set_but_no_proto_header(client_factory):
    """With hops>0 but no X-Forwarded-Proto, fall back to scope scheme (http in tests)."""
    with client_factory(trusted_proxy_hops=1) as c:
        r = c.get("/api/health")
        assert "strict-transport-security" not in r.headers


def test_live_weather_is_cached(client, upstream):
    first = client.get("/api/live/weather/cuttack")
    assert first.status_code == 200
    assert first.json()["days"][0] == {
        "date": "2026-10-24",
        "rain_mm": 1.2,
        "rain_probability_pct": 40,
        "tmax_c": 31.0,
        "tmin_c": 22.0,
        "wind_max_kmh": 12.0,
    }
    client.get("/api/live/weather/cuttack")
    assert len(upstream.calls) == 1, "second request must be served from cache"
    assert upstream.calls[0].url.params["latitude"] and upstream.calls[0].url.params["timezone"] == "Asia/Kolkata"


def test_live_weather_upstream_failure_is_502(client, upstream):
    upstream.fail = True
    r = client.get("/api/live/weather/puri")
    assert r.status_code == 502
    assert "unavailable" in r.json()["detail"]


def test_live_rate_limit(client_factory):
    with client_factory(live_rate_limit_per_minute=2) as c:
        assert c.get("/api/live/weather/cuttack").status_code == 200
        assert c.get("/api/live/weather/cuttack").status_code == 200
        r = c.get("/api/live/weather/cuttack")
        assert r.status_code == 429
        assert int(r.headers["retry-after"]) >= 1


def _make_request(client_host: str = "10.0.0.1", xff: str | None = None, settings=None) -> MagicMock:
    req = MagicMock()
    req.client = MagicMock()
    req.client.host = client_host
    headers = {"x-forwarded-for": xff} if xff is not None else {}
    req.headers = MagicMock()
    req.headers.get = lambda k, default=None: headers.get(k, default)
    req.app = MagicMock()
    req.app.state = MagicMock()
    req.app.state.settings = settings
    return req


def test_client_ip_ignores_spoofed_leftmost_xff_when_hops_zero():
    req = _make_request(
        client_host="10.0.0.1",
        xff="1.2.3.4, 5.6.7.8",
        settings=Settings(_env_file=None, trusted_proxy_hops=0),
    )
    assert client_ip(req) == "10.0.0.1"


def test_client_ip_uses_socket_peer_when_hops_zero_regardless_of_xff():
    req = _make_request(
        client_host="10.0.0.1",
        xff="99.99.99.99",
        settings=Settings(_env_file=None, trusted_proxy_hops=0),
    )
    assert client_ip(req) == "10.0.0.1"


def test_client_ip_falls_back_to_peer_when_xff_shorter_than_hops():
    req = _make_request(
        client_host="10.0.0.1",
        xff="1.2.3.4",
        settings=Settings(_env_file=None, trusted_proxy_hops=3),
    )
    assert client_ip(req) == "10.0.0.1"


def test_client_ip_falls_back_to_peer_when_xff_malformed():
    req = _make_request(
        client_host="10.0.0.1",
        xff="not-an-ip",
        settings=Settings(_env_file=None, trusted_proxy_hops=1),
    )
    assert client_ip(req) == "10.0.0.1"


def test_client_ip_falls_back_to_peer_when_xff_absent():
    req = _make_request(
        client_host="10.0.0.1",
        xff=None,
        settings=Settings(_env_file=None, trusted_proxy_hops=1),
    )
    assert client_ip(req) == "10.0.0.1"


def test_client_ip_uses_nth_entry_from_right_of_xff():
    req = _make_request(
        client_host="10.0.0.1",
        xff="203.0.113.10, 198.51.100.5, 192.0.2.7",
        settings=Settings(_env_file=None, trusted_proxy_hops=2),
    )
    # 2nd from right of [203.0.113.10, 198.51.100.5, 192.0.2.7] is 198.51.100.5
    assert client_ip(req) == "198.51.100.5"


def test_client_ip_strips_trailing_port_from_candidate():
    req = _make_request(
        client_host="10.0.0.1",
        xff="203.0.113.10:8080",
        settings=Settings(_env_file=None, trusted_proxy_hops=1),
    )
    assert client_ip(req) == "203.0.113.10"


def test_market_prices_disabled_without_key(client, upstream):
    assert client.get("/api/live/market-prices/cuttack").status_code == 503
    assert not upstream.calls


def test_market_prices_with_key_never_leaks_it(client_factory, upstream):
    with client_factory(data_gov_in_api_key=SECRET) as c:
        assert c.get("/api/meta").json()["features"]["market_prices"] is True
        r = c.get("/api/live/market-prices/cuttack", params={"commodity": "paddy"})
        assert r.status_code == 200
        body = r.json()
        assert body["district_markets"][0]["modal_price"] == 2200.0
        assert len(body["state_markets"]) == 1  # the malformed record is dropped
        assert SECRET not in r.text
        assert upstream.calls[0].url.params["api-key"] == SECRET  # sent upstream only
        assert c.get("/api/live/market-prices/cuttack", params={"commodity": "uranium"}).status_code == 404
        assert c.get("/api/live/market-prices/cuttack", params={"commodity": "Paddy!"}).status_code == 422


def test_cors_is_off_by_default_and_configurable(client_factory):
    with client_factory() as c:
        r = c.get("/api/health", headers={"Origin": "https://evil.example"})
        assert "access-control-allow-origin" not in r.headers
    with client_factory(cors_origins="https://ok.example, https://also.example") as c:
        r = c.get("/api/health", headers={"Origin": "https://ok.example"})
        assert r.headers["access-control-allow-origin"] == "https://ok.example"


def test_spa_serving_and_path_traversal(client_factory, tmp_path):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><title>KrushiMitra</title>", encoding="utf-8")
    (dist / "assets" / "app.js").write_text("console.log(1)", encoding="utf-8")
    (dist / "robots.txt").write_text("User-agent: *", encoding="utf-8")
    (tmp_path / "secret.txt").write_text("top secret", encoding="utf-8")
    with client_factory(frontend_dist=dist) as c:
        assert "KrushiMitra" in c.get("/").text
        assert "KrushiMitra" in c.get("/district/cuttack").text  # client-side route
        assert c.get("/assets/app.js").text == "console.log(1)"
        assert c.get("/robots.txt").text == "User-agent: *"
        assert "top secret" not in c.get("/..%2Fsecret.txt").text
        assert c.get("/api/nope").status_code == 404  # API 404s are not swallowed by the SPA


def test_uvicorn_production_flags_ignore_rotating_xff():
    """Integration test: start real uvicorn with production flags and FORWARDED_ALLOW_IPS=*.

    Rotating X-Forwarded-For must NOT bypass the per-IP rate limit because:
    1. --no-proxy-headers stops uvicorn from overwriting request.client.host.
    2. trusted_proxy_hops defaults to 0, so client_ip() ignores X-Forwarded-For entirely.
    """
    import os
    import signal
    import subprocess
    import sys
    import time

    import httpx

    port = 8199
    env = dict(os.environ)
    env["FORWARDED_ALLOW_IPS"] = "*"
    env["LIVE_RATE_LIMIT_PER_MINUTE"] = "2"

    proc = subprocess.Popen(  # noqa: S603 - test starts uvicorn with hardcoded args
        [
            sys.executable,
            "-m",
            "uvicorn",
            "backend.app.main:create_app",
            "--factory",
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
            "--no-proxy-headers",
            "--no-server-header",
        ],
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    try:
        base = f"http://127.0.0.1:{port}"
        # Wait for server to be ready
        ready = False
        for _ in range(50):
            try:
                r = httpx.get(f"{base}/api/health", timeout=1.0)
                if r.status_code == 200:
                    ready = True
                    break
            except Exception:  # noqa: S110 - swallowing connection errors while waiting for server
                pass
            time.sleep(0.2)
        assert ready, "uvicorn did not become ready"

        # Rotate X-Forwarded-For on every request - all must hit the same rate-limit bucket
        for i, spoofed in enumerate(["1.2.3.4", "5.6.7.8", "9.10.11.12"]):
            r = httpx.get(
                f"{base}/api/live/weather/cuttack",
                headers={"x-forwarded-for": spoofed},
                timeout=5.0,
            )
            if i < 2:
                assert r.status_code == 200, f"request {i} should be allowed: {r.status_code}"
            else:
                assert r.status_code == 429, f"rotating X-Forwarded-For must not bypass rate limit: {r.status_code}"
                assert int(r.headers["retry-after"]) >= 1
    finally:
        proc.send_signal(signal.SIGTERM)
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
