# KrushiMitra AI — Interview Story & Quick Reference

> **Live App:** https://krushimitra-ai-92y0.onrender.com  
> **Repository:** https://github.com/YashPandit09/KrushiMitraAi  
> **Stack:** Python · FastAPI · scikit-learn / LightGBM · React · TypeScript · Vite · Docker · GitHub Actions · Render

---

## 30-Second Elevator Pitch

> "KrushiMitra AI is an open, end-to-end Kharif rice yield forecasting platform for all 30 districts of Odisha. Unlike typical student ML projects built on a static Kaggle CSV, it ingests real public data — DES/UPAg crop statistics, NASA POWER daily weather, NOAA IBTrACS cyclone tracks, and geoBoundaries — runs leakage-free rolling backtests from 2015–2024, reports calibrated 80%/90% prediction intervals instead of misleading point estimates, and ships as a hardened FastAPI + React/TypeScript web app with Odia (`ଓଡ଼ିଆ`) language support, full CI/CD, and a live deployment on Render."

---

## The Crisp Story (Problem → Decisions → Proof)

### 1. Problem
Smallholder farmers and agri planners in Odisha rely on district-level rice yield figures that are only published *after* harvest. Existing prototypes often use fake data or report overconfident single-number predictions without telling users how uncertain they are.

### 2. Engineering & ML Decisions
- **Real, reproducible pipeline (`python -m pipeline all`)**: Combines **810 district-seasons (1998–2024)** across 30 Odisha districts with daily weather and cyclone proximity features.
- **No data leakage**: Each issue date (`Jul`, `Aug`, `Sep`, `Oct`, `Nov`) uses *only* the weather, cyclone, and yield data available up to that point.
- **Honest model selection**: Compares four candidates (`trend`, `ridge`, `lgbm`, `ensemble`) using online rolling selection over the previous 8 seasons.
- **Calibrated uncertainty**: Split-conformal prediction intervals widen automatically based on past errors — achieving **88–90% empirical coverage** for the nominal 80% range in 2015–2024 out-of-sample tests.
- **Farmer-first UX**: Interactive choropleth map, color-blind-safe scales, quick district search (`/` shortcut), paddy quintal-per-acre conversion, live weather/mandi proxies with caching, and Odia (`ଓଡ଼ିଆ`) i18n.

### 3. Production & Security Hardening
- **Real security bug found and fixed (`PR #27`)**: The rate limiter originally trusted `FORWARDED_ALLOW_IPS="*"` with uvicorn's default proxy headers, letting clients spoof `X-Forwarded-For` to bypass rate limits.
  - Added `--no-proxy-headers` to uvicorn production commands and removed `FORWARDED_ALLOW_IPS`.
  - Implemented `trusted_proxy_hops` parsing from the **right** of `X-Forwarded-For` with safe fallback to the socket peer.
  - Measured the exact live proxy chain on Render (`spoofed 1.1.1.1` → client IP → Cloudflare edge → Render internal proxy), confirmed position **3 from the right**, and deployed `TRUSTED_PROXY_HOPS=3` with diagnostic logging disabled.
- **Full CI/CD pipeline**: GitHub Actions runs `ruff`, `pytest`, `oxlint`, `tsc`, `vitest`, Playwright smoke tests, Docker build & smoke test, `gitleaks`, `pip-audit`, `npm audit`, and `CodeQL` on every PR.

---

## Tough Interview Questions (Crisp Answers)

### *"Why does your weather model only beat the trend in Oct/Nov (+0.04 skill)?"*
> "Early in the season (`Jul`–`Sep`), we don't yet observe critical grain-filling rainfall, late cyclones, or the key missing drivers — **irrigation coverage, soil properties, reservoir levels, and satellite NDVI**. Rather than cherry-picking an overfitted model to claim fake accuracy, the pipeline evaluates every candidate strictly out-of-sample and automatically falls back to the district `trend` when weather adjustments hurt accuracy. Knowing *when not to trust your own ML model* is one of the most important parts of shipping real ML systems."

### *"Why split-conformal prediction intervals?"*
> "Official district yields are noisy and swing sharply during cyclones or droughts, so assuming Gaussian errors fails. Split-conformal intervals are distribution-free, use only past out-of-sample misses, and give farmers an honest range — hitting **88–90% coverage** for our 80% interval on unseen 2015–2024 seasons."

### *"What would you build next?"*
1. **MODIS NDVI/EVI** (`MOD13Q1`) for actual mid-season crop vigor.
2. **Reservoir storage & groundwater** (National Water Informatics Centre) to separate canal-irrigated districts (e.g., Bargarh, Cuttack) from rainfed KBK districts.
3. **Soil texture / pH / organic carbon** (SoilGrids / ISRO Bhuvan) as interaction terms with rainfall and heat.
4. **Live mandi prices** enabled in production via `DATA_GOV_IN_API_KEY` on Render.

---

## Role-Specific Framing

| Target Role | What to Lead With |
|---|---|
| **ML / Data Science Intern** | Reproducible pipeline, leakage-free rolling backtests, online model selection, split-conformal intervals, honest failure analysis |
| **Backend / Full-Stack SWE Intern** | FastAPI + React/TS architecture, response caching, Odia i18n, accessible choropleth map, Playwright smoke tests, Docker |
| **Cloud / DevOps / Security Intern** | `X-Forwarded-For` spoofing fix & measured proxy hops (`TRUSTED_PROXY_HOPS=3`), strict CSP, CodeQL/`gitleaks`/`pip-audit`/`npm audit` CI gates |

---

## Pre-Demo Reminder
Render's free tier spins down when idle (~50s cold start). Open `https://krushimitra-ai-92y0.onrender.com/api/health` a minute before any interview or live demo so the site loads instantaneously.
