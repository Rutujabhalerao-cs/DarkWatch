import { useEffect, useState } from "react";
import { Bell, KeyRound, LogOut, Mail, ShieldCheck, UserRound } from "lucide-react";

export default function SettingsPage({ user, emailAlertsEnabled, onSaveNotificationSettings, onLogout }) {
  const [alertsEnabled, setAlertsEnabled] = useState(emailAlertsEnabled);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setAlertsEnabled(emailAlertsEnabled);
  }, [emailAlertsEnabled]);

  async function save() {
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      await onSaveNotificationSettings(alertsEnabled);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="settings-layout">
      <div className="page-stack">
        <section className="panel settings-card">
          <div className="section-title"><div className="section-icon cyan"><UserRound size={18} /></div><div><h2>Profile</h2><p>Account information for this workspace.</p></div></div>
          <div className="setting-field"><label>Email address</label><div className="readonly-field"><Mail size={15} />{user?.email || "—"}<span>VERIFIED ACCOUNT</span></div></div>
        </section>
        <section className="panel settings-card">
          <div className="section-title"><div className="section-icon amber"><Bell size={18} /></div><div><h2>Notifications</h2><p>Configure simulated alert preferences.</p></div></div>
          <div className="setting-switch-row"><div><strong>Email alert simulation</strong><span>Show a local notification summary when a scan finds matches.</span></div><button className={`toggle ${alertsEnabled ? "toggle-on" : ""}`} onClick={() => setAlertsEnabled(!alertsEnabled)} role="switch" aria-checked={alertsEnabled} aria-label="Toggle simulated email alerts" /></div>
          <div className="mock-notice"><Bell size={14} /> Email delivery is disabled. This project uses mock mode and will not send messages.</div>
          {error && <div className="inline-error" role="alert">{error}</div>}
          <div className="setting-actions"><span>{saved ? "Preferences saved." : ""}</span><button className="button button-secondary" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save preferences"}</button></div>
        </section>
      </div>
      <div className="page-stack">
        <section className="panel settings-card">
          <div className="section-title"><div className="section-icon green"><ShieldCheck size={18} /></div><div><h2>Security</h2><p>Session and scanning controls.</p></div></div>
          <div className="security-list">
            <div><KeyRound size={16} /><span><strong>Authentication</strong><small>JWT protected API session</small></span><i>ACTIVE</i></div>
            <div><ShieldCheck size={16} /><span><strong>Scan boundaries</strong><small>Local synthetic fixtures only</small></span><i>ENFORCED</i></div>
            <div><Mail size={16} /><span><strong>Email provider</strong><small>SendGrid-compatible mock mode</small></span><i>MOCK</i></div>
          </div>
          <button className="button button-danger-outline logout-button" onClick={onLogout}><LogOut size={15} /> Sign out</button>
        </section>
        <div className="privacy-card"><ShieldCheck size={17} /><div><strong>Privacy by design</strong><p>All source content is synthetic, local, and sanitized before it appears in the dashboard.</p></div></div>
      </div>
    </div>
  );
}
