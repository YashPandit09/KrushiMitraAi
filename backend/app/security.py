"""Security headers and a small in-memory rate limiter."""

from __future__ import annotations

import ipaddress
import logging
import math
import threading
import time
from collections import deque

from fastapi import HTTPException, Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

log = logging.getLogger(__name__)

# The app is fully self-hosted (no CDNs, no third-party fonts or trackers), so the policy can be
# strict. Inline styles are allowed because the charting library sets style attributes.
APP_CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
    "font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; "
    "frame-ancestors 'none'"
)
# FastAPI's interactive docs load Swagger UI / ReDoc from jsDelivr.
DOCS_CSP = (
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data: https://fastapi.tiangolo.com; "
    "worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
)
DOCS_PATHS = ("/api/docs", "/api/redoc")

BASE_HEADERS = {
    b"x-content-type-options": b"nosniff",
    b"x-frame-options": b"DENY",
    b"referrer-policy": b"strict-origin-when-cross-origin",
    b"permissions-policy": b"camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    b"cross-origin-opener-policy": b"same-origin",
    b"cross-origin-resource-policy": b"same-origin",
}


class SecurityHeadersMiddleware:
    """Pure ASGI middleware (works with streaming and static responses)."""

    def __init__(self, app: ASGIApp, trusted_proxy_hops: int = 0) -> None:
        self.app = app
        self.trusted_proxy_hops = trusted_proxy_hops

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path: str = scope.get("path", "")
        csp = DOCS_CSP if path.startswith(DOCS_PATHS) else APP_CSP
        # With trusted proxies, the rightmost X-Forwarded-Proto tells us the original
        # scheme; otherwise uvicorn's scope scheme is authoritative.
        https = scope.get("scheme") == "https"
        if not https and self.trusted_proxy_hops > 0:
            proto = scope.get("headers", [])
            proto_values = [v.decode().lower() for k, v in proto if k.lower() == b"x-forwarded-proto"]
            if proto_values:
                https = proto_values[-1].strip() == "https"

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = [(k, v) for k, v in message.get("headers", []) if k.lower() not in BASE_HEADERS]
                headers.extend(BASE_HEADERS.items())
                headers.append((b"content-security-policy", csp.encode()))
                if https:
                    headers.append((b"strict-transport-security", b"max-age=31536000; includeSubDomains"))
                message["headers"] = headers
            await send(message)

        await self.app(scope, receive, send_with_headers)


class RateLimiter:
    """Sliding-window limit per client IP. In-memory: fine for a single instance."""

    def __init__(self, limit: int, window_seconds: float = 60.0, max_clients: int = 50_000) -> None:
        self.limit = limit
        self.window = window_seconds
        self.max_clients = max_clients
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            if len(self._hits) > self.max_clients:  # bound memory under abuse
                self._hits.clear()
            hits = self._hits.setdefault(key, deque())
            while hits and now - hits[0] > self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                retry = max(1, math.ceil(self.window - (now - hits[0])))
                raise HTTPException(status_code=429, detail="Too many requests", headers={"Retry-After": str(retry)})
            hits.append(now)


def client_ip(request: Request) -> str:
    """Return the client address used for rate limiting.

    Default (``trusted_proxy_hops == 0``): the socket peer is used and
    ``X-Forwarded-For`` is ignored entirely, so a client-controlled
    ``X-Forwarded-For`` cannot split the rate-limit bucket.

    When ``trusted_proxy_hops == N > 0``: the Nth entry from the RIGHT of
    ``X-Forwarded-For`` is used, falling back to the socket peer when the header
    is absent, shorter than N entries, or unparseable. This matches the deployed
    model where only the nearest trusted proxy's client address is meaningful.
    """
    settings = getattr(request.app.state, "settings", None)
    hops = getattr(settings, "trusted_proxy_hops", 0) if settings else 0
    peer = request.client.host if request.client else "unknown"

    if hops <= 0:
        return peer

    xff = request.headers.get("x-forwarded-for")
    if settings and getattr(settings, "log_forwarded_for", False) and xff:
        log.info("x_forwarded_for=%s peer=%s", xff, peer)

    if not xff:
        return peer
    entries = [e.strip() for e in xff.split(",") if e.strip()]
    if len(entries) < hops:
        return peer
    candidate = entries[-hops]
    # Strip a trailing port: "1.2.3.4:8080" -> "1.2.3.4"; "[::1]:8080" -> "[::1]".
    if candidate.startswith("["):
        host = candidate.split("]", 1)[0] + "]"
    elif ":" in candidate:
        host = candidate.rsplit(":", 1)[0]
    else:
        host = candidate
    try:
        ipaddress.ip_address(host)
    except ValueError:
        return peer
    return host
