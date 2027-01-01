import {
  Activity,
  Bell,
  ChartNoAxesCombined,
  FileText,
  Radar,
  Search,
  Settings,
  Shield,
  Tags,
  X,
} from "lucide-react";

const navigation = [
  { id: "overview", label: "Overview", icon: ChartNoAxesCombined },
  { id: "keywords", label: "Keyword manager", icon: Tags },
  { id: "findings", label: "Findings", icon: Search },
  { id: "alerts", label: "Mock alerts", icon: Bell },
  { id: "scanner", label: "Scanner", icon: Radar },
  { id: "reports", label: "Reports", icon: FileText },
  { id: "settings", label: "Settings", icon: Settings },
];

export default function Sidebar({ active, onNavigate, open, onClose, email }) {
  return (
    <>
      {open && <button className="sidebar-backdrop" onClick={onClose} aria-label="Close navigation" />}
      <aside className={`sidebar ${open ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Shield size={21} /></div>
          <div>
            <strong>darkwatch</strong>
            <span>THREAT INTELLIGENCE</span>
          </div>
          <button className="icon-button mobile-close" onClick={onClose} aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>

        <div className="workspace-label">WORKSPACE</div>
        <div className="workspace-select">
          <span className="workspace-dot" />
          <span>Personal workspace</span>
          <span className="workspace-caret">⌄</span>
        </div>

        <nav className="side-nav" aria-label="Main navigation">
          <div className="nav-caption">MONITORING</div>
          {navigation.slice(0, 5).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-item ${active === id ? "nav-item-active" : ""}`}
              onClick={() => onNavigate(id)}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {id === "findings" && <span className="nav-live-dot" />}
            </button>
          ))}
          <div className="nav-caption nav-caption-spaced">INSIGHTS</div>
          {navigation.slice(5).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-item ${active === id ? "nav-item-active" : ""}`}
              onClick={() => onNavigate(id)}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="environment-card">
            <div className="environment-title"><Activity size={14} /> SYSTEM STATUS</div>
            <div className="environment-status"><span className="status-pulse" /> Local simulation active</div>
            <p>Only synthetic fixture data is scanned.</p>
          </div>
          <div className="profile-row">
            <div className="avatar">{(email || "U").slice(0, 1).toUpperCase()}</div>
            <div className="profile-copy">
              <strong>Analyst account</strong>
              <span title={email}>{email}</span>
            </div>
            <Bell size={16} className="profile-bell" />
          </div>
        </div>
      </aside>
    </>
  );
}
