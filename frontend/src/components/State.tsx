import { Link } from "react-router";
import { ApiError } from "../api";

export function MapSkeleton({ label = "Loading Odisha map and forecasts…" }: { label?: string }) {
  return (
    <div className="rb-skeleton-grid" role="status" aria-live="polite" aria-label={label}>
      <div className="rb-skeleton-hero" aria-hidden="true" />
      <div className="grid-2">
        <div className="rb-map-skeleton" aria-hidden="true">
          <div className="rb-skeleton-bar" style={{ width: "42%", height: 18 }} />
          <div className="rb-skeleton-bar" style={{ width: "64%", height: 12, marginTop: 8 }} />
          <div className="rb-skeleton-canvas" />
        </div>
        <div className="stack">
          <div className="rb-card-skeleton" aria-hidden="true">
            <div className="rb-skeleton-bar" style={{ width: "55%", height: 14 }} />
            <div className="rb-skeleton-bar" style={{ width: "40%", height: 44, marginTop: 10 }} />
            <div className="rb-skeleton-tiles">
              <div className="rb-skeleton-tile" />
              <div className="rb-skeleton-tile" />
              <div className="rb-skeleton-tile" />
            </div>
          </div>
          <div className="rb-card-skeleton" aria-hidden="true">
            <div className="rb-skeleton-bar" style={{ width: "48%", height: 16 }} />
            <div className="rb-skeleton-bar" style={{ width: "90%", height: 12, marginTop: 12 }} />
            <div className="rb-skeleton-bar" style={{ width: "78%", height: 12, marginTop: 8 }} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <p className="state-msg" role="status" aria-live="polite">
      {label}
    </p>
  );
}

export function ErrorNote({ error }: { error: Error }) {
  const notFound = error instanceof ApiError && error.status === 404;
  return (
    <div className="notice warn" role="alert" style={{ margin: "24px 0" }}>
      <strong>{notFound ? "Not found." : "Something went wrong."}</strong> {error.message}.{" "}
      {notFound ? <Link to="/">Back to the outlook</Link> : "Please try again in a moment."}
    </div>
  );
}

export function WarningIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="var(--serious)" d="M12 2 1 21h22L12 2Zm0 6 7.5 11h-15L12 8Z" />
      <path fill="var(--serious)" d="M11 11h2v4h-2zM11 16.5h2v2h-2z" />
    </svg>
  );
}
