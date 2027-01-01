import { Bell, Mail, ShieldCheck } from "lucide-react";
import EmptyState from "../components/EmptyState.jsx";

function formatTimestamp(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Timestamp unavailable" : date.toLocaleString();
}

export default function AlertsPage({ notifications, loading = false, error = "" }) {
  return (
    <section className="panel alerts-panel">
      <div className="alerts-disclaimer"><ShieldCheck size={17} /><div><strong>Mock email mode</strong><span>These are in-app simulation records only. No emails are sent and no email provider is contacted.</span></div></div>
      <div className="panel-header alerts-heading"><div><h2>Simulated email notices <span className="count-badge">{notifications.length}</span></h2><p>Alerts created after local fixture scans find authorized keywords.</p></div></div>
      <p className="alerts-data-note">Severity and read/unread state are not provided by the notification API. Delivery status below is not a read status.</p>
      {error && <div className="global-error alerts-error" role="alert">{error}</div>}
      {loading && notifications.length === 0 ? (
        <div className="alerts-loading" role="status">Loading simulated alerts…</div>
      ) : notifications.length ? (
        <div className="alert-list">
          {notifications.map((notice) => (
            <article className="alert-card" key={notice.id}>
              <div className="alert-icon"><Mail size={17} /></div>
              <div className="alert-content">
                <div className="alert-title-row"><strong>{notice.subject}</strong><span className="mock-status">Delivery: {notice.status}</span></div>
                <p>{notice.body}</p>
                <div className="alert-detail-labels">
                  <span className="alert-unavailable">Severity not provided</span>
                  <span className="alert-unavailable">Read status not provided</span>
                </div>
                <div className="alert-meta"><time dateTime={notice.created_at}>{formatTimestamp(notice.created_at)}</time></div>
              </div>
            </article>
          ))}
        </div>
      ) : error ? null : <EmptyState title="No mock alerts yet"><span className="empty-alert-icon"><Bell size={13} /></span>Enable simulated email alerts in Settings, then run a scan that produces a fixture match.</EmptyState>}
    </section>
  );
}
