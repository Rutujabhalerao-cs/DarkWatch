import { useState } from "react";
import { AlertCircle, CheckCircle2, Database, Radar, Search, ShieldCheck } from "lucide-react";

const SCAN_STATUS_LABELS = {
  queued: "Scan queued",
  running: "Scan running",
  completed: "Scan completed",
  failed: "Scan failed",
};

export default function ScannerPage({
  onScan,
  onCheckStatus,
  lastScan,
  scanning,
  pollingPaused = false,
  checkingStatus = false,
}) {
  const [error, setError] = useState("");

  async function run() {
    setError("");
    try {
      await onScan();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <div className="scanner-layout">
      <section className="panel scanner-main">
        <div className="scanner-radar"><div className="radar-ring ring-one" /><div className="radar-ring ring-two" /><div className="radar-ring ring-three" /><div className="radar-sweep" /><div className="radar-core"><Radar size={28} /></div><span className="radar-blip blip-one" /><span className="radar-blip blip-two" /></div>
        <span className="eyebrow-label">SIMULATION ENGINE</span>
        <h2>Run a safe scan</h2>
        <p className="scanner-description">DarkWatch checks your enabled keywords against local synthetic HTML and text fixtures. No external hosts are contacted and no real stolen data is used.</p>
        <button className="button button-primary scan-large" onClick={run} disabled={scanning}><Search size={17} /> {scanning ? "Scan in progress…" : "Simulate scan"}</button>
        {scanning && <div className="scan-progress"><span /></div>}
        {error && <div className="inline-error scanner-error"><AlertCircle size={15} />{error}</div>}
        <div className="scanner-safe-note"><ShieldCheck size={15} /> Local-only · Read-only fixture access · No network requests</div>
      </section>

      <section className="panel scan-result-panel">
        <div className="panel-header"><div><h2>Latest scan result</h2><p>Most recent simulation status</p></div></div>
        {lastScan ? (
          <div className="scan-result">
            <div className={`scan-complete ${lastScan.status === "failed" ? "scan-failed" : ""} ${["queued", "running"].includes(lastScan.status) ? "scan-active" : ""}`}>
              {lastScan.status === "completed"
                ? <CheckCircle2 size={20} />
                : lastScan.status === "failed"
                  ? <AlertCircle size={20} />
                  : <Radar size={20} />}
              <div>
                <strong>{SCAN_STATUS_LABELS[lastScan.status] || "Scan status unavailable"}</strong>
                <span>{new Date(lastScan.completed_at || lastScan.started_at).toLocaleString()}</span>
              </div>
            </div>
            {lastScan.error && <div className="inline-error"><AlertCircle size={14} />{lastScan.error}</div>}
            {pollingPaused && ["queued", "running"].includes(lastScan.status) && (
              <div className="scan-polling-paused">
                <div className="inline-error" role="status">
                  <AlertCircle size={14} /> Automatic status checks are paused.
                </div>
                <button
                  className="button button-secondary"
                  onClick={onCheckStatus}
                  disabled={checkingStatus}
                >
                  {checkingStatus ? "Checking status…" : "Check status manually"}
                </button>
              </div>
            )}
            <div className="result-metrics">
              <div><Database size={16} /><span>Sources checked</span><strong>{lastScan.sources_checked}</strong></div>
              <div><Search size={16} /><span>Matches found</span><strong>{lastScan.matches_found}</strong></div>
            </div>
            <div className="result-mode">Execution mode <strong>LOCAL MOCK</strong></div>
            <div className="scan-id">Scan ID <code>{lastScan.id}</code></div>
          </div>
        ) : <div className="scan-placeholder"><Radar size={20} /><span>Run a scan to see results here.</span></div>}
        <div className="scan-source-count"><span>FIXTURE COLLECTION</span><strong>5 synthetic sources</strong><small>Fictional data for demonstration only</small></div>
      </section>
    </div>
  );
}
