import DOMPurify from "dompurify";
import { useMemo, useState } from "react";
import { Clock3, Search, ShieldAlert, X } from "lucide-react";
import EmptyState from "../components/EmptyState.jsx";

const SEVERITIES = ["critical", "high", "medium", "low"];

function formatSource(source) {
  const fixture = source?.replace(/^mock-source:/, "").replace(/[_-]+/g, " ");
  if (!fixture) return "Mock source";
  return `Mock fixture · ${fixture.replace(/\b\w/g, (letter) => letter.toUpperCase())}`;
}

function formatTimestamp(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Timestamp unavailable" : date.toLocaleString();
}

export default function FindingsPage({
  findings,
  onOpenFinding,
  selectedFinding,
  detailLoading,
  onCloseFinding,
  loading = false,
  error = "",
  latestScan = null,
}) {
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("all");
  const [sortOrder, setSortOrder] = useState("newest");
  const visibleFindings = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return findings
      .filter((finding) => {
        const matchesSeverity = severity === "all" || finding.severity === severity;
        const matchesKeyword = finding.keyword.toLowerCase().includes(normalizedQuery);
        return matchesSeverity && matchesKeyword;
      })
      .sort((left, right) => {
        const leftTime = Date.parse(left.detected_at);
        const rightTime = Date.parse(right.detected_at);
        const leftInvalid = Number.isNaN(leftTime);
        const rightInvalid = Number.isNaN(rightTime);
        if (leftInvalid || rightInvalid) {
          if (leftInvalid !== rightInvalid) return leftInvalid ? 1 : -1;
          return 0;
        }
        return sortOrder === "newest" ? rightTime - leftTime : leftTime - rightTime;
      });
  }, [findings, query, severity, sortOrder]);

  return (
    <section className="panel findings-panel">
      <div className="panel-header">
        <div><h2>Detected findings <span className="count-badge">{findings.length}</span></h2><p>Sanitized excerpts from local synthetic fixtures. No credential data is collected.</p></div>
      </div>
      {latestScan && (
        <div className={`finding-scan-status finding-scan-${latestScan.status}`} role="status">
          <span>Latest scan</span>
          <strong>{latestScan.status}</strong>
          {Number.isFinite(latestScan.matches_found) && <span>{latestScan.matches_found} matches</span>}
        </div>
      )}
      <div className="findings-toolbar">
        <label className="finding-search">
          <Search size={15} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by keyword" aria-label="Search by keyword" />
        </label>
        <label className="severity-filter">
          <span>Severity</span>
          <select value={severity} onChange={(event) => setSeverity(event.target.value)} aria-label="Filter by severity">
            <option value="all">All levels</option>
            {SEVERITIES.map((level) => <option value={level} key={level}>{level[0].toUpperCase() + level.slice(1)}</option>)}
          </select>
        </label>
        <label className="severity-filter">
          <span>Sort</span>
          <select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} aria-label="Sort findings">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>
      </div>
      {error && <div className="global-error findings-error" role="alert">{error}</div>}
      {loading && findings.length === 0 ? (
        <div className="findings-loading" role="status">Loading findings…</div>
      ) : visibleFindings.length ? (
        <div className="findings-list">
          {visibleFindings.map((finding) => (
            <article className="finding-card" key={finding.id}>
              <div className="finding-topline">
                <div className="finding-keyword"><Search size={14} /> Matched <strong>{finding.keyword}</strong></div>
                <span className={`severity severity-${finding.severity}`}>{finding.severity} risk</span>
              </div>
              <div className="finding-id">FINDING ID <code>{finding.id}</code></div>
              <p className="finding-snippet">{DOMPurify.sanitize(finding.snippet, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] })}</p>
              <div className="finding-meta">
                <span className="source-label">SOURCE <strong>{formatSource(finding.source)}</strong></span>
                <span><Clock3 size={13} /> {formatTimestamp(finding.detected_at)}</span>
                <span className="confidence-label">Confidence: {finding.confidence}</span>
                <span className="status-pill"><span /> {finding.status}</span>
                <button className="text-button finding-details-button" onClick={() => onOpenFinding(finding)}>View details</button>
              </div>
            </article>
          ))}
        </div>
      ) : error ? null : (
        <EmptyState title={findings.length ? "No matching findings" : "No findings to review"}>
          {findings.length
            ? "Try another search term or severity level."
            : "Add one of the sample terms and run a simulated scan against local fixtures."}
        </EmptyState>
      )}
      {(selectedFinding || detailLoading) && (
        <div className="finding-detail-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onCloseFinding()}>
          <section className="finding-detail-panel" role="dialog" aria-modal="true" aria-labelledby="finding-detail-title">
            <div className="panel-header">
              <div><span className="eyebrow-label">FINDING RECORD</span><h2 id="finding-detail-title">Finding details</h2></div>
              <button className="icon-button" onClick={onCloseFinding} aria-label="Close finding details"><X size={18} /></button>
            </div>
            {detailLoading ? <p className="detail-loading" role="status">Loading finding details…</p> : (
              <>
                <div className="detail-severity-row"><ShieldAlert size={18} /><span className={`severity severity-${selectedFinding.severity}`}>{selectedFinding.severity}</span></div>
                <dl className="finding-detail-list">
                  <div><dt>Keyword</dt><dd>{selectedFinding.keyword}</dd></div>
                  <div><dt>Source</dt><dd>{formatSource(selectedFinding.source)}</dd></div>
                  <div><dt>Detected</dt><dd>{formatTimestamp(selectedFinding.detected_at)}</dd></div>
                  <div><dt>Confidence</dt><dd>{selectedFinding.confidence}</dd></div>
                  <div><dt>Status</dt><dd>{selectedFinding.status}</dd></div>
                  <div><dt>Finding ID</dt><dd><code>{selectedFinding.id}</code></dd></div>
                </dl>
                <p className="finding-snippet detail-snippet">
                  {DOMPurify.sanitize(selectedFinding.snippet, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] })}
                </p>
              </>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
