# Security policy

## Reporting a vulnerability

Please **do not open a public issue**. Report privately through GitHub's
[private vulnerability reporting](https://github.com/YashPandit09/KrushiMitraAi/security/advisories/new)
(Security tab -> "Report a vulnerability"). You should get an acknowledgement within a few days.

Only the latest `main` branch (and the `latest` container image) is supported.

## How the app is designed to be safe to run in public

- **No accounts, no personal data.** The app stores nothing about its visitors. All forecast data is read-only and
  generated offline by the pipeline.
- **No secrets in the repository.** The only optional secret (`DATA_GOV_IN_API_KEY`) is read from the environment
  on the server and is never sent to the browser. CI scans the full git history with gitleaks.
- **Bounded, allow-listed outbound calls.** The two live proxies (Open-Meteo weather, data.gov.in prices) only
  accept a known district slug and a known commodity key, call fixed HTTPS hosts with timeouts, do not follow
  redirects and cache responses - so traffic to the app cannot be amplified into traffic to third parties.
- **Rate limiting** on the live endpoints (per client IP, configurable).
- **Strict browser policy.** Content-Security-Policy (`default-src 'self'`, no third-party scripts, fonts or
  trackers), `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy, a locked-down Permissions-Policy and HSTS
  when served over HTTPS.
- **Input validation** on every parameter (path patterns, enums, ranges); errors never expose stack traces.
- **Hardened container.** Slim base image, non-root user, no server banner; `docker-compose.yml` adds a read-only
  root filesystem, drops all Linux capabilities and sets `no-new-privileges`.
- **Supply chain.** Pinned Python dependencies and an npm lockfile, Dependabot updates, `pip-audit`, `npm audit`,
  CodeQL analysis, and an SBOM plus provenance attestation on every published image.
- **Safe model artefacts.** No pickled objects are loaded at runtime (the API serves JSON/CSV only), so tampered
  model files cannot execute code.

## Deployment notes

- The container runs uvicorn without `--proxy-headers`, so `request.client.host` is always the
  socket peer and a client-controlled `X-Forwarded-For` cannot evade the per-IP rate limit.
- The rate limiter keys on the socket peer by default (`trusted_proxy_hops=0`). If you deploy
  behind one or more trusted proxies, set `TRUSTED_PROXY_HOPS=N` so rate limiting uses the Nth
  entry from the right of `X-Forwarded-For` (falling back to the socket peer when the header is
  short or unparseable). Do not guess N: enable `LOG_FORWARDED_FOR=1` temporarily after
  deploying to observe the real header, then set N accordingly.
- The rate limiter is in memory and per instance; for multiple replicas, put a limit at the proxy as well.
- Leave `CORS_ORIGINS` empty unless another site genuinely needs to call the API.
