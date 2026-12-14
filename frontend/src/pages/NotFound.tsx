import { Link } from "react-router";

export default function NotFound() {
  return (
    <div className="page-head">
      <h1>We couldn't find that page</h1>
      <p>
        That link may be outdated or mistyped. Head back to the Odisha Kharif outlook to explore all 30 districts.
      </p>
      <div className="tag-row" style={{ marginTop: 12 }}>
        <Link className="district-chip" to="/">
          ← Go to Outlook
        </Link>
      </div>
    </div>
  );
}
