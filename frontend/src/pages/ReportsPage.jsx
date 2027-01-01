import { useState } from "react";
import { Download, FileJson, FileSpreadsheet, Plus, RefreshCw, X } from "lucide-react";
import EmptyState from "../components/EmptyState.jsx";

const REPORT_FORMATS = [
  {
    format: "json",
    label: "JSON report",
    description: "Machine-readable data with full finding metadata.",
    category: "STRUCTURED DATA",
  },
  {
    format: "csv",
    label: "CSV report",
    description: "Open findings in your preferred spreadsheet tool.",
    category: "SPREADSHEET READY",
  },
];

function formatTimestamp(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Timestamp unavailable" : date.toLocaleString();
}

function FormatIcon({ format, size = 18 }) {
  return format === "json" ? <FileJson size={size} /> : <FileSpreadsheet size={size} />;
}

export default function ReportsPage({
  reports,
  onGenerate,
  onView,
  onDownload,
  loading = false,
  error = "",
}) {
  const [generating, setGenerating] = useState("");
  const [downloadingId, setDownloadingId] = useState("");
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");
  const [selectedReport, setSelectedReport] = useState(null);
  const [detailContent, setDetailContent] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  async function generate(format) {
    setGenerating(format);
    setActionError("");
    setSuccess("");
    try {
      await onGenerate(format);
      setSuccess(`${format.toUpperCase()} report generated successfully.`);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setGenerating("");
    }
  }

  async function download(report) {
    if (downloadingId) return;
    setDownloadingId(report.id);
    setActionError("");
    setSuccess("");
    try {
      await onDownload(report);
      setSuccess(`${report.format.toUpperCase()} report download started.`);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setDownloadingId("");
    }
  }

  async function view(report) {
    setSelectedReport(report);
    setDetailContent("");
    setDetailError("");
    setDetailLoading(true);
    setActionError("");
    try {
      setDetailContent(await onView(report));
    } catch (requestError) {
      setDetailError(requestError.message);
    } finally {
      setDetailLoading(false);
    }
  }

  const visibleError = error || actionError;

  return (
    <div className="page-stack">
      <section className="report-intro">
        <div className="report-intro-icon"><FileJson size={22} /></div>
        <div><h2>Build an intelligence report</h2><p>Generate a downloadable snapshot of your current synthetic findings.</p></div>
      </section>
      <div className="report-format-grid">
        {REPORT_FORMATS.map(({ format, label, description, category }) => (
          <article className="panel report-format-card" key={format}>
            <div className={`format-icon ${format}`}><FormatIcon format={format} size={22} /></div>
            <span className="format-label">{category}</span>
            <h3>{label}</h3>
            <p>{description}</p>
            <button
              className="button button-secondary"
              onClick={() => generate(format)}
              disabled={Boolean(generating) || Boolean(downloadingId)}
            >
              {generating === format ? <RefreshCw className="spin" size={16} /> : <Plus size={16} />}
              {generating === format ? `Generating ${format.toUpperCase()}…` : `Generate ${format.toUpperCase()}`}
            </button>
          </article>
        ))}
      </div>
      {visibleError && <div className="inline-error report-feedback" role="alert">{visibleError}</div>}
      {success && <div className="report-success" role="status">{success}</div>}
      <section className="panel report-history">
        <div className="panel-header"><div><h2>Report history <span className="count-badge">{reports.length}</span></h2><p>Reports generated in your workspace</p></div></div>
        {loading && reports.length === 0 ? (
          <div className="report-loading" role="status">Loading report history…</div>
        ) : reports.length ? (
          <div className="report-list">
            {reports.map((report) => {
              const supported = REPORT_FORMATS.some((item) => item.format === report.format);
              return (
                <article className="report-row" key={report.id}>
                  <div className={`report-file-icon ${supported ? report.format : ""}`}>
                    {supported ? <FormatIcon format={report.format} /> : <FileJson size={18} />}
                  </div>
                  <div className="report-file-info">
                    <strong>
                      DarkWatch findings report
                      <span className={`filetype-badge ${supported ? report.format : ""}`}>
                        {supported ? report.format.toUpperCase() : "UNSUPPORTED"}
                      </span>
                    </strong>
                    <span>Report ID: <code>{report.id}</code></span>
                    <span>Created <time dateTime={report.created_at}>{formatTimestamp(report.created_at)}</time></span>
                    {report.status && <span>Status: {report.status}</span>}
                  </div>
                  <div className="report-row-actions">
                    <button className="text-button" onClick={() => view(report)} disabled={!supported}>
                      View details
                    </button>
                    <button
                      className="button button-download"
                      onClick={() => download(report)}
                      disabled={!supported || Boolean(downloadingId)}
                    >
                      {downloadingId === report.id ? <RefreshCw className="spin" size={15} /> : <Download size={15} />}
                      {downloadingId === report.id ? "Preparing…" : "Download"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : visibleError ? null : (
          <EmptyState title="No reports generated">Choose a format above to generate your first report.</EmptyState>
        )}
      </section>
      {selectedReport && (
        <div
          className="report-detail-backdrop"
          onMouseDown={(event) => event.target === event.currentTarget && setSelectedReport(null)}
        >
          <section className="report-detail-panel" role="dialog" aria-modal="true" aria-labelledby="report-detail-title">
            <div className="panel-header">
              <div><span className="format-label">REPORT RECORD</span><h2 id="report-detail-title">Report details</h2></div>
              <button className="icon-button" onClick={() => setSelectedReport(null)} aria-label="Close report details"><X size={18} /></button>
            </div>
            <dl className="report-detail-list">
              <div><dt>Report ID</dt><dd><code>{selectedReport.id}</code></dd></div>
              <div><dt>Report type</dt><dd>{selectedReport.format.toUpperCase()}</dd></div>
              <div><dt>Generated</dt><dd>{formatTimestamp(selectedReport.created_at)}</dd></div>
              <div><dt>Status</dt><dd>{selectedReport.status || "Not provided by the report API"}</dd></div>
            </dl>
            <h3 className="report-preview-heading">Report contents</h3>
            {detailLoading ? (
              <p className="report-detail-loading" role="status">Loading report contents…</p>
            ) : detailError ? (
              <div className="inline-error" role="alert">{detailError}</div>
            ) : (
              <pre className="report-preview">{detailContent}</pre>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
