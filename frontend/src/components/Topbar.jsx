import { Menu, Search, ShieldCheck } from "lucide-react";

const titles = {
  overview: ["Overview", "Monitor your organization's exposure signals."],
  keywords: ["Keyword manager", "Choose the terms DarkWatch checks in local fixtures."],
  findings: ["Findings", "Review sanitized matches from synthetic sources."],
  alerts: ["Mock alerts", "Review simulated email notices stored in this workspace."],
  scanner: ["Scanner", "Run a safe simulation against local sample data."],
  reports: ["Reports", "Generate and download a snapshot of your findings."],
  settings: ["Settings", "Manage your profile and notification preferences."],
};

export default function Topbar({ page, onMenu, onScan, scanning }) {
  const [title, subtitle] = titles[page] || titles.overview;
  return (
    <header className="topbar">
      <button className="icon-button menu-button" onClick={onMenu} aria-label="Open navigation">
        <Menu size={20} />
      </button>
      <div className="page-heading">
        <div className="breadcrumb">DARKWATCH <span>/</span> {title.toUpperCase()}</div>
        <div className="heading-row">
          <div>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
        </div>
      </div>
      <div className="topbar-actions">
        <div className="secure-label"><ShieldCheck size={15} /> LOCAL MOCK MODE</div>
        <button
          className="button button-primary topbar-scan"
          onClick={onScan}
          disabled={scanning}
          aria-label={scanning ? "Scan in progress" : "Simulate scan"}
        >
        <Search size={16} /> {scanning ? "Scan in progress…" : "Simulate scan"}
        </button>
      </div>
    </header>
  );
}
