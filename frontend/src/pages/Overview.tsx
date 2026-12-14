import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../api";
import { classFor, DIVERGING, SEQUENTIAL, tokenVar } from "../colors";
import { ChoroplethMap, ScaleLegend, type MapDatum } from "../components/ChoroplethMap";
import { Figure } from "../components/Figure";
import {
  AnimatedReveal,
  BlurText,
  CountUp,
  HeroBackdrop,
  ShinyText,
  SplitText,
  SpotlightCard,
} from "../components/reactbits";
import { ErrorNote, MapSkeleton } from "../components/State";
import { dateLabel, leadName, signedPct, tHa } from "../format";
import { useAsync } from "../hooks";
import type { Forecast, Lead } from "../types";

type SortKey = "name" | "forecast" | "anomaly" | "rain";

export default function Overview() {
  const meta = useAsync((s) => api.meta(s), []);
  const geo = useAsync((s) => api.geojson(s), []);
  const districts = useAsync((s) => api.districts(s), []);
  const card = useAsync((s) => api.modelCard(s), []);

  const years = useMemo(
    () => (meta.data ? Object.keys(meta.data.forecast_years).map(Number).sort((a, b) => a - b) : []),
    [meta.data],
  );
  const [params, setParams] = useSearchParams();
  const yearParam = Number(params.get("season"));
  const yearSel = years.includes(yearParam) ? yearParam : null;
  const leadSel = params.get("lead") as Lead | null;
  const selectedDistrict = params.get("district") ?? "";
  const setYear = (y: number) =>
    setParams(
      (p) => {
        p.set("season", String(y));
        return p;
      },
      { replace: true },
    );
  const setLead = (l: Lead) =>
    setParams(
      (p) => {
        p.set("lead", l);
        return p;
      },
      { replace: true },
    );
  const selectDistrict = (slug: string | null) =>
    setParams(
      (p) => {
        if (slug) p.set("district", slug);
        else p.delete("district");
        return p;
      },
      { replace: true },
    );
  const [colorChoice, setColorBy] = useState<"anomaly" | "level" | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "anomaly", desc: false });
  const [query, setQuery] = useState("");
  const [showAllDistricts, setShowAllDistricts] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) return;
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const year = yearSel ?? years[years.length - 1];
  const available = meta.data?.forecast_years[String(year)] ?? [];
  const lead = leadSel && available.includes(leadSel) ? leadSel : available[available.length - 1];
  const map = useAsync((s) => (year && lead ? api.forecastMap(year, lead, s) : Promise.resolve(undefined)), [year, lead]);

  const names = useMemo(() => Object.fromEntries((districts.data ?? []).map((d) => [d.slug, d.name])), [districts.data]);
  const rows: Forecast[] = useMemo(() => map.data?.districts ?? [], [map.data]);

  const filteredDistricts = useMemo(() => {
    const list = districts.data ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((d) => d.name.toLowerCase().includes(q) || d.aliases.some((a) => a.toLowerCase().includes(q)));
  }, [districts.data, query]);

  const anyDeviation = rows.some((r) => Math.abs(r.forecast_t_ha / r.trend_t_ha - 1) > 0.03);
  const colorBy = colorChoice ?? (anyDeviation ? "anomaly" : "level");
  const scale = colorBy === "anomaly" ? DIVERGING : SEQUENTIAL;
  const mapData = useMemo(() => {
    const out: Record<string, MapDatum> = {};
    for (const r of rows) {
      out[r.district_slug] = {
        slug: r.district_slug,
        name: names[r.district_slug] ?? r.district_slug,
        value: colorBy === "anomaly" ? (r.forecast_t_ha / r.trend_t_ha - 1) * 100 : r.forecast_t_ha,
        lines: [
          { label: "Forecast", value: tHa(r.forecast_t_ha) },
          { label: "80% range", value: `${r.lo80.toFixed(2)}–${r.hi80.toFixed(2)}` },
          { label: "vs trend", value: signedPct((r.forecast_t_ha / r.trend_t_ha - 1) * 100) },
        ],
      };
    }
    return out;
  }, [rows, names, colorBy]);

  if (meta.error) return <ErrorNote error={meta.error} />;
  if (!meta.data || !geo.data) return <MapSkeleton />;

  const latest = meta.data.last_season_with_official_yield;
  const status = year > latest + 1 ? "in season" : "awaiting official figures";
  const below = rows.filter((r) => r.forecast_t_ha < r.trend_t_ha * 0.97).length;
  const typical = card.data && lead ? card.data.chosen.test_by_lead[lead] : undefined;
  const stateTypical = card.data && lead ? card.data.chosen.state_test_by_lead?.[lead] : undefined;
  const coverage = card.data && lead ? card.data.chosen.coverage[lead]?.["80"]?.coverage : undefined;
  const st = map.data?.state;

  const sorted = [...rows].sort((a, b) => {
    const val = (r: Forecast) =>
      sort.key === "name"
        ? (names[r.district_slug] ?? "")
        : sort.key === "forecast"
          ? r.forecast_t_ha
          : sort.key === "anomaly"
            ? r.forecast_t_ha / r.trend_t_ha
            : r.season_rain_anomaly_pct;
    const va = val(a);
    const vb = val(b);
    const c = typeof va === "string" ? va.localeCompare(vb as string) : (va as number) - (vb as number);
    return sort.desc ? -c : c;
  });
  const th = (key: SortKey, label: string, num = true) => (
    <th className={num ? "num" : undefined} aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : "none"}>
      <button type="button" onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : false }))}>
        {label}
        {sort.key === key ? (sort.desc ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );

  const table = (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {th("name", "District", false)}
            {th("forecast", "Forecast (t/ha)")}
            <th className="num">80% range</th>
            {th("anomaly", "vs trend")}
            {th("rain", "Season rain vs normal")}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const cls = classFor(scale, mapData[r.district_slug]?.value);
            const anom = (r.forecast_t_ha / r.trend_t_ha - 1) * 100;
            return (
              <tr key={r.district_slug}>
                <td>
                  <span className="dot" style={{ background: cls ? tokenVar(cls.token) : "transparent" }} aria-hidden="true" />
                  <Link className="row-link" to={`/district/${r.district_slug}?season=${year}&lead=${lead}`}>
                    {names[r.district_slug] ?? r.district_slug}
                  </Link>
                </td>
                <td className="num">
                  <strong>{r.forecast_t_ha.toFixed(2)}</strong>
                </td>
                <td className="num muted">
                  {r.lo80.toFixed(2)}–{r.hi80.toFixed(2)}
                </td>
                <td className="num">
                  {anom > 0 ? <span style={{ color: "var(--div-pos)" }}>{signedPct(anom)}</span> : anom < 0 ? <span style={{ color: "var(--div-neg)" }}>{signedPct(anom)}</span> : <span>{signedPct(anom)}</span>}
                </td>
                <td className="num">{signedPct(r.season_rain_anomaly_pct)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <HeroBackdrop>
        <div className="rb-pill-badge">
          <span className="rb-pulse-dot" aria-hidden="true" />
          <ShinyText>
            Kharif {year} · {status} &nbsp;|&nbsp; Weather data through {dateLabel(meta.data.weather_through)}
          </ShinyText>
        </div>
        <SplitText
          as="h1"
          text="Kharif rice yield outlook for Odisha's 30 districts"
          effect="rise"
          splitType="chars"
          delay={18}
          duration={0.62}
          staggerFrom="start"
          trigger="mount"
          hoverEffect="lift"
        />
        <BlurText>
          Each forecast starts from the district&apos;s long-run yield trend and — at issue dates where that has proven
          useful — adjusts it for this season&apos;s rainfall, soil moisture, heat and cyclones, using only what was known on
          the issue date. Ranges are calibrated on past misses.
        </BlurText>

        {districts.data && districts.data.length > 0 && (
          <div className="district-finder" style={{ marginTop: 16 }}>
            <div className="finder-header">
              <div className="finder-input-wrap">
                <svg
                  className="finder-icon"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  ref={searchInputRef}
                  type="search"
                  className="finder-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Jump to your district (e.g. Cuttack, Puri, Balangir)…"
                  aria-label="Search Odisha districts"
                />
                {!query && (
                  <kbd className="finder-kbd" aria-hidden="true">
                    /
                  </kbd>
                )}
              </div>
              <button
                type="button"
                className="finder-toggle"
                aria-expanded={showAllDistricts}
                onClick={() => setShowAllDistricts((v) => !v)}
              >
                {showAllDistricts ? "Collapse" : `Show all ${districts.data.length}`}
              </button>
            </div>
            <div
              className={`chip-list ${showAllDistricts ? "is-expanded" : "is-scroll"}`}
              role="list"
              aria-label="Quick district links"
            >
              {filteredDistricts.map((d) => {
                const isSelected = selectedDistrict.toLowerCase() === d.slug.toLowerCase();
                return (
                  <Link
                    key={d.slug}
                    role="listitem"
                    className={`district-chip${isSelected ? " is-active" : ""}`}
                    to={`/district/${d.slug}?season=${year}&lead=${lead}`}
                    onClick={() => selectDistrict(d.slug)}
                  >
                    {d.name}
                  </Link>
                );
              })}
              {filteredDistricts.length === 0 && (
                <span className="small muted">No district matches "{query}".</span>
              )}
            </div>
          </div>
        )}
      </HeroBackdrop>

      <AnimatedReveal delayMs={80}>
      <div className="filters" role="group" aria-label="Forecast filters">
        <label className="field">
          Season
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => (
              <option key={y} value={y}>
                Kharif {y}
                {y > latest + 1 ? " (in season)" : " (awaiting official figures)"}
              </option>
            ))}
          </select>
        </label>
        <div className="field">
          Forecast issued after
          <div className="seg" role="group" aria-label="Forecast issue date">
            {meta.data.leads.map((l) => (
              <button key={l} type="button" aria-pressed={l === lead} disabled={!available.includes(l)} onClick={() => setLead(l)}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          Colour districts by
          <div className="seg" role="group" aria-label="Map colour">
            <button type="button" aria-pressed={colorBy === "anomaly"} onClick={() => setColorBy("anomaly")}>
              vs trend
            </button>
            <button type="button" aria-pressed={colorBy === "level"} onClick={() => setColorBy("level")}>
              Yield
            </button>
          </div>
        </div>
      </div>
      </AnimatedReveal>

      <div className="grid-2">
        <Figure
          title={colorBy === "anomaly" ? "Forecast compared with each district&apos;s trend" : "Forecast yield by district"}
          subtitle={`${rows.length || 30} districts shown · Kharif ${year}, issued after the ${lead ? leadName(lead) : ""}. Select a district for details.`}
          table={table}
          busy={map.loading}
          footnote="Rice yields are milled-rice equivalent, as published by the Directorate of Economics & Statistics."
        >
          <ChoroplethMap
            geojson={geo.data}
            data={mapData}
            linkQuery={`season=${year}&lead=${lead}`}
            scale={scale}
            ariaLabel={`Map of Odisha districts coloured by ${colorBy === "anomaly" ? "forecast versus trend" : "forecast yield"}`}
            legend={<ScaleLegend scale={scale} title={colorBy === "anomaly" ? "Forecast vs trend" : "Forecast, t/ha"} />}
          />
        </Figure>

        <div className="stack">
          <AnimatedReveal delayMs={160}>
            <SpotlightCard ariaLabelledBy="state-h" spotlightColor="rgba(16, 185, 129, 0.15)">
              <div className="hero">
                <span className="hero-label" id="state-h">
                  Odisha, area-weighted forecast
                </span>
                <span className="hero-value">
                  {st ? <CountUp to={st.forecast_t_ha} decimals={2} durationMs={550} /> : "–"}
                  <small>t/ha</small>
                </span>
                <span className="hero-meta">
                  {st ? `80% range ${st.lo80.toFixed(2)}–${st.hi80.toFixed(2)} · trend ${st.trend_t_ha.toFixed(2)}` : ""}
                </span>
                {st && (
                  <div className="hero-range-bar" aria-hidden="true">
                    <div
                      className="hero-range-fill"
                      style={{ width: `${Math.min(100, Math.max(12, (st.forecast_t_ha / 3.5) * 100))}%` }}
                    />
                  </div>
                )}
              </div>
              <div className="tiles">
                <div className="tile">
                  <div className="tile-label">vs trend</div>
                  <div className="tile-value">
                    {st != null ? signedPct((st.forecast_t_ha / st.trend_t_ha - 1) * 100, 1) : "–"}
                  </div>
                  <div className="tile-note">weather &amp; cyclone adjustment</div>
                </div>
                <div className="tile">
                  <div className="tile-label">Districts below trend</div>
                  <div className="tile-value">
                    {rows.length ? <CountUp to={below} decimals={0} durationMs={500} /> : "–"}{" "}
                    <span className="muted small">of {rows.length}</span>
                  </div>
                  <div className="tile-note">more than 3% below</div>
                </div>
                <div className="tile">
                  <div className="tile-label">Weather data through</div>
                  <div className="tile-value" style={{ fontSize: "1.05rem" }}>
                    {dateLabel(meta.data.weather_through)}
                  </div>
                  <div className="tile-note">NASA POWER, daily</div>
                </div>
              </div>
            </SpotlightCard>
          </AnimatedReveal>

          <AnimatedReveal delayMs={220}>
            <SpotlightCard ariaLabelledBy="trust-h" spotlightColor="rgba(16, 185, 129, 0.15)">
              <h2 id="trust-h">How much to trust this</h2>
              {typical ? (
                <>
                  <div className="trust-stats">
                    <div className="trust-stat">
                      <div className="trust-stat-num">
                        <CountUp to={typical.mape} decimals={0} durationMs={550} suffix="%" />
                      </div>
                      <div className="trust-stat-label">Avg. district miss (2015–24)</div>
                    </div>
                    {stateTypical && (
                      <div className="trust-stat">
                        <div className="trust-stat-num">
                          <CountUp to={stateTypical.mape} decimals={0} durationMs={550} suffix="%" />
                        </div>
                        <div className="trust-stat-label">Avg. state-wide miss</div>
                      </div>
                    )}
                    <div className="trust-stat">
                      <div className="trust-stat-num">
                        {coverage != null ? (
                          <CountUp to={Math.round(coverage * 100)} decimals={0} durationMs={550} suffix="%" />
                        ) : (
                          "–"
                        )}
                      </div>
                      <div className="trust-stat-label">Inside 80% range</div>
                    </div>
                  </div>
                  <p className="sub" style={{ marginBottom: 6 }}>
                    In 2015–2024 backtests at this issue date, district forecasts missed the official yield by{" "}
                    <strong>{typical.mape.toFixed(0)}%</strong> on average
                    {stateTypical ? (
                      <>
                        {" "}
                        (the state-wide figure by <strong>{stateTypical.mape.toFixed(0)}%</strong>)
                      </>
                    ) : null}
                    . The 80% range contained the official figure {coverage != null ? `${Math.round(coverage * 100)}%` : "–"}{" "}
                    of the time.
                  </p>
                </>
              ) : (
                <p className="sub">Loading backtest results…</p>
              )}
              <p className="small muted" style={{ margin: 0 }}>
                District statistics swing a lot from year to year. Use the range, not just the central number.{" "}
                <Link to="/methodology">See how it works</Link>.
              </p>
            </SpotlightCard>
          </AnimatedReveal>
        </div>
      </div>
    </>
  );
}
