import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, LoaderCircle, LogOut } from "lucide-react";
import Sidebar from "./components/Sidebar.jsx";
import Topbar from "./components/Topbar.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import OverviewPage from "./pages/OverviewPage.jsx";
import KeywordsPage from "./pages/KeywordsPage.jsx";
import FindingsPage from "./pages/FindingsPage.jsx";
import ScannerPage from "./pages/ScannerPage.jsx";
import ReportsPage from "./pages/ReportsPage.jsx";
import SettingsPage from "./pages/SettingsPage.jsx";
import AlertsPage from "./pages/AlertsPage.jsx";
import { api } from "./services/api.js";

const INITIAL_SCAN_POLL_INTERVAL_MS = 1500;
const MAX_SCAN_POLL_INTERVAL_MS = 15000;

const EMPTY_STATS = {
  monitored_keywords: 0,
  total_scans: 0,
  total_findings: 0,
  high_priority_findings: 0,
  threat_distribution: [],
  recent_activity: [],
};

export default function App() {
  const [session, setSession] = useState(null);
  const [page, setPage] = useState("overview");
  const [stats, setStats] = useState(EMPTY_STATS);
  const [keywords, setKeywords] = useState([]);
  const [findings, setFindings] = useState([]);
  const [reports, setReports] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [emailAlertsEnabled, setEmailAlertsEnabled] = useState(true);
  const [lastScan, setLastScan] = useState(null);
  const [selectedFinding, setSelectedFinding] = useState(null);
  const [findingDetailLoading, setFindingDetailLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanPollingPaused, setScanPollingPaused] = useState(false);
  const [checkingScanStatus, setCheckingScanStatus] = useState(false);
  const scanRequestInFlight = useRef(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [error, setError] = useState("");
  const [findingsError, setFindingsError] = useState("");
  const [notificationsError, setNotificationsError] = useState("");
  const [reportsError, setReportsError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const refreshData = useCallback(async () => {
    if (!session?.token) return;
    setError("");
    setFindingsError("");
    setNotificationsError("");
    setReportsError("");
    setLoading(true);
    try {
      const findingsRequest = api.findings(session.token).catch((requestError) => {
        setFindingsError(requestError.message);
        throw requestError;
      });
      const notificationsRequest = api.notifications(session.token).catch((requestError) => {
        setNotificationsError(requestError.message);
        throw requestError;
      });
      const reportsRequest = api.reports(session.token).catch((requestError) => {
        setReportsError(requestError.message);
        throw requestError;
      });
      const [nextStats, nextKeywords, nextFindings, nextReports, nextNotifications, nextNotificationSettings] = await Promise.all([
        api.stats(session.token),
        api.keywords(session.token),
        findingsRequest,
        reportsRequest,
        notificationsRequest,
        api.notificationSettings(session.token),
      ]);
      setStats(nextStats);
      setKeywords(nextKeywords);
      setFindings(nextFindings);
      setReports(nextReports);
      setNotifications(nextNotifications);
      setEmailAlertsEnabled(nextNotificationSettings.email_alerts_enabled);
    } catch (requestError) {
      if (requestError.message === "Invalid or expired token." || requestError.message === "Authentication required.") {
        setSession(null);
      } else {
        setError(requestError.message);
      }
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  useEffect(() => {
    if (
      !session?.token ||
      !lastScan?.id ||
      scanPollingPaused ||
      !["queued", "running"].includes(lastScan.status)
    ) {
      return undefined;
    }

    let active = true;
    let nextPollInterval = INITIAL_SCAN_POLL_INTERVAL_MS;
    const pollStatus = async () => {
      try {
        const status = await api.scanStatus(session.token, lastScan.id);
        if (!active) return null;
        setLastScan(status);
        if (status.status === "completed" || status.status === "failed") {
          await refreshData();
        }
        return status;
      } catch (requestError) {
        if (!active) return null;
        if (requestError.status === 429) {
          setScanPollingPaused(true);
          setError(
            "Automatic scan status checks stopped after an API rate limit (HTTP 429). Wait for the limit to reset, then check status manually.",
          );
          return null;
        }
        setError(requestError.message);
        return lastScan;
      }
    };
    let timeout;
    const poll = async () => {
      const status = await pollStatus();
      if (active && status && ["queued", "running"].includes(status.status)) {
        nextPollInterval = Math.min(nextPollInterval * 2, MAX_SCAN_POLL_INTERVAL_MS);
        timeout = window.setTimeout(poll, nextPollInterval);
      }
    };
    timeout = window.setTimeout(poll, INITIAL_SCAN_POLL_INTERVAL_MS);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [session, lastScan?.id, lastScan?.status, refreshData, scanPollingPaused]);

  async function authenticate(mode, email, password) {
    setAuthBusy(true);
    setAuthError("");
    try {
      const result = mode === "login"
        ? await api.login(email, password)
        : await api.register(email, password);
      setSession(result);
      setPage("overview");
    } catch (requestError) {
      setAuthError(requestError.message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function runScan() {
    if (
      !session ||
      scanRequestInFlight.current ||
      ["queued", "running"].includes(lastScan?.status)
    ) return;
    scanRequestInFlight.current = true;
    setScanning(true);
    setScanPollingPaused(false);
    setError("");
    try {
      const result = await api.simulateScan(session.token);
      setLastScan(result);
      await refreshData();
      return result;
    } finally {
      scanRequestInFlight.current = false;
      setScanning(false);
    }
  }

  async function checkScanStatus() {
    if (!session?.token || !lastScan?.id || checkingScanStatus) return;
    setCheckingScanStatus(true);
    setError("");
    try {
      const status = await api.scanStatus(session.token, lastScan.id);
      setLastScan(status);
      if (status.status === "completed" || status.status === "failed") {
        setScanPollingPaused(false);
        await refreshData();
      }
    } catch (requestError) {
      setError(
        requestError.status === 429
          ? "Manual scan status check was rate limited (HTTP 429). Automatic checks remain paused; wait before checking again."
          : requestError.message,
      );
    } finally {
      setCheckingScanStatus(false);
    }
  }

  async function runQuickScan() {
    navigate("scanner");
    try {
      await runScan();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function addKeyword(value) {
    const created = await api.addKeyword(session.token, value);
    setKeywords((current) => [created, ...current]);
    setStats((current) => ({
      ...current,
      monitored_keywords: current.monitored_keywords + 1,
    }));
  }

  async function toggleKeyword(keyword) {
    const updated = await api.updateKeyword(session.token, keyword.id, {
      enabled: !keyword.enabled,
    });
    setKeywords((current) => current.map((item) => item.id === keyword.id ? { ...item, enabled: updated.enabled } : item));
    setStats((current) => ({
      ...current,
      monitored_keywords: current.monitored_keywords + (updated.enabled ? 1 : -1),
    }));
  }

  async function editKeyword(keyword, value) {
    const updated = await api.updateKeyword(session.token, keyword.id, { value });
    setKeywords((current) =>
      current.map((item) => item.id === keyword.id ? { ...item, ...updated } : item),
    );
  }

  async function deleteKeyword(keyword) {
    if (!window.confirm(`Delete monitoring keyword "${keyword.value}"?`)) return;
    await api.deleteKeyword(session.token, keyword.id);
    setKeywords((current) => current.filter((item) => item.id !== keyword.id));
    setStats((current) => ({
      ...current,
      monitored_keywords: current.monitored_keywords - (keyword.enabled ? 1 : 0),
    }));
  }

  async function generateReport(format) {
    setError("");
    setReportsError("");
    const report = await api.generateReport(session.token, format);
    setReports((current) => [{ id: report.id, format: report.format, created_at: report.created_at }, ...current]);
    return report;
  }

  async function readReport(report) {
    setError("");
    setReportsError("");
    const result = await api.downloadReport(session.token, report.id);
    return result.blob.text();
  }

  async function saveNotificationSettings(enabled) {
    const saved = await api.updateNotificationSettings(session.token, enabled);
    setEmailAlertsEnabled(saved.email_alerts_enabled);
  }

  async function downloadReport(report) {
    setError("");
    setReportsError("");
    const result = await api.downloadReport(session.token, report.id);
    const url = URL.createObjectURL(result.blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = result.filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function openFinding(finding) {
    setSelectedFinding(null);
    setFindingDetailLoading(true);
    setError("");
    setFindingsError("");
    try {
      setSelectedFinding(await api.finding(session.token, finding.id));
    } catch (requestError) {
      setError(requestError.message);
      setFindingsError(requestError.message);
    } finally {
      setFindingDetailLoading(false);
    }
  }

  function logout() {
    setSession(null);
    setPage("overview");
    setStats(EMPTY_STATS);
    setKeywords([]);
    setFindings([]);
    setReports([]);
    setNotifications([]);
    setLastScan(null);
    setScanPollingPaused(false);
    setCheckingScanStatus(false);
    setSelectedFinding(null);
    setFindingsError("");
    setNotificationsError("");
    setReportsError("");
  }

  function navigate(nextPage) {
    setPage(nextPage);
    setSidebarOpen(false);
    setError("");
    if (nextPage !== "findings") setFindingsError("");
    if (nextPage !== "alerts") setNotificationsError("");
    if (nextPage !== "reports") setReportsError("");
    if (nextPage !== "findings") setSelectedFinding(null);
  }

  if (!session) {
    return (
      <AuthPage
        onAuthenticate={authenticate}
        busy={authBusy}
        error={authError}
        clearError={() => setAuthError("")}
      />
    );
  }

  const scanActive = scanning || ["queued", "running"].includes(lastScan?.status);
  let content;
  if (page === "overview") content = <OverviewPage stats={stats} findings={findings} onNavigate={navigate} />;
  else if (page === "keywords") content = <KeywordsPage keywords={keywords} onAdd={addKeyword} onEdit={editKeyword} onToggle={toggleKeyword} onDelete={deleteKeyword} busy={loading} />;
  else if (page === "findings") content = <FindingsPage findings={findings} onOpenFinding={openFinding} selectedFinding={selectedFinding} detailLoading={findingDetailLoading} onCloseFinding={() => setSelectedFinding(null)} loading={loading} error={findingsError} latestScan={lastScan} />;
  else if (page === "alerts") content = <AlertsPage notifications={notifications} loading={loading} error={notificationsError} />;
  else if (page === "scanner") content = <ScannerPage onScan={runScan} onCheckStatus={checkScanStatus} lastScan={lastScan} scanning={scanActive} pollingPaused={scanPollingPaused} checkingStatus={checkingScanStatus} />;
  else if (page === "reports") content = <ReportsPage reports={reports} onGenerate={generateReport} onView={readReport} onDownload={downloadReport} loading={loading} error={reportsError} />;
  else content = <SettingsPage user={session.user} emailAlertsEnabled={emailAlertsEnabled} onSaveNotificationSettings={saveNotificationSettings} onLogout={logout} />;
  const pageError = page === "findings" ? findingsError : page === "alerts" ? notificationsError : page === "reports" ? reportsError : "";

  return (
    <div className="app-shell">
      <Sidebar active={page} onNavigate={navigate} open={sidebarOpen} onClose={() => setSidebarOpen(false)} email={session.user.email} />
      <main className="main-area">
        <Topbar page={page} onMenu={() => setSidebarOpen(true)} onScan={runQuickScan} scanning={scanActive} />
        {error && !pageError && (
          <div className="global-error" role="alert"><AlertCircle size={16} />{error}<button onClick={() => setError("")} aria-label="Dismiss error">×</button></div>
        )}
        <div className="main-content">
          {loading && <div className="loading-indicator"><LoaderCircle size={15} className="spin" /> Syncing workspace…</div>}
          {content}
        </div>
        <footer className="app-footer"><span>© {new Date().getFullYear()} DARKWATCH</span><span>MOCK DATA ONLY <i /> LOCAL SIMULATION</span><button onClick={logout}><LogOut size={13} /> Sign out</button></footer>
      </main>
    </div>
  );
}
