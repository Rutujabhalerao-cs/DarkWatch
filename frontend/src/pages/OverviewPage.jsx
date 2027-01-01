import { useMemo } from "react";
import { Bar, Doughnut } from "react-chartjs-2";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Clock3,
  Eye,
  Radar,
} from "lucide-react";
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
} from "chart.js";
import EmptyState from "../components/EmptyState.jsx";
import StatCard from "../components/StatCard.jsx";

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

const formatDate = (value) =>
  value ? new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "—";

export default function OverviewPage({ stats, findings, onNavigate }) {
  const counts = useMemo(() => {
    const map = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const item of stats?.threat_distribution || []) map[item.severity] = item.count;
    return map;
  }, [stats]);

  const doughnutData = {
    labels: ["Critical", "High", "Medium", "Low"],
    datasets: [{
      data: [counts.critical, counts.high, counts.medium, counts.low],
      backgroundColor: ["#e94d63", "#fa8b61", "#f5b84b", "#35d6a0"],
      borderColor: "#111923",
      borderWidth: 5,
      hoverOffset: 4,
    }],
  };
  const barData = {
    labels: ["Critical", "High", "Medium", "Low"],
    datasets: [{
      label: "Findings",
      data: [counts.critical, counts.high, counts.medium, counts.low],
      backgroundColor: ["#e94d63", "#fa8b61", "#f5b84b", "#35d6a0"],
      borderRadius: 5,
      maxBarThickness: 26,
    }],
  };
  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: "#182330",
        titleColor: "#eaf2f8",
        bodyColor: "#a6b6c4",
        padding: 10,
        cornerRadius: 8,
      },
    },
  };
  const recent = stats?.recent_activity || [];

  return (
    <>
      <div className="notice-banner">
        <div className="notice-symbol"><ShieldIcon /></div>
        <div><strong>Simulation environment</strong><span>DarkWatch scans fictional local fixtures only. No external sources are contacted.</span></div>
        <span className="notice-mode">SAFE MODE</span>
      </div>
      <section className="stats-grid">
        <StatCard label="MONITORED KEYWORDS" value={stats?.monitored_keywords ?? 0} detail="Active watch terms" icon={Eye} />
        <StatCard label="SIMULATED SCANS" value={stats?.total_scans ?? 0} detail="Local fixture runs" icon={Radar} tone="cyan" />
        <StatCard label="TOTAL FINDINGS" value={stats?.total_findings ?? 0} detail="Synthetic matches" icon={Activity} tone="violet" />
        <StatCard label="HIGH PRIORITY" value={stats?.high_priority_findings ?? 0} detail="Requires review" icon={AlertTriangle} tone="red" />
      </section>

      <section className="dashboard-grid">
        <article className="panel distribution-panel">
          <div className="panel-header">
            <div><h2>Threat distribution</h2><p>Severity breakdown across matched fixture data</p></div>
            <button className="subtle-select">All findings <span>⌄</span></button>
          </div>
          {(stats?.total_findings || 0) > 0 ? (
            <div className="distribution-content">
              <div className="doughnut-wrap">
                <Doughnut data={doughnutData} options={{ ...chartOptions, cutout: "76%" }} />
                <div className="doughnut-center"><strong>{stats.total_findings}</strong><span>matches</span></div>
              </div>
              <div className="legend-list">
                {[
                  ["Critical", counts.critical, "critical"],
                  ["High", counts.high, "high"],
                  ["Medium", counts.medium, "amber"],
                  ["Low", counts.low, "green"],
                ].map(([label, count, color]) => (
                  <div className="legend-row" key={label}>
                    <span className={`legend-dot ${color}`} /> <span>{label}</span><strong>{count}</strong>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <EmptyState title="No findings yet">Add a watch keyword and run a simulation to populate this chart.</EmptyState>
          )}
        </article>

        <article className="panel activity-panel">
          <div className="panel-header">
            <div><h2>Severity overview</h2><p>Findings grouped by risk level</p></div>
            <span className="chart-period">ALL TIME</span>
          </div>
          <div className="bar-chart">
            {(stats?.total_findings || 0) > 0 ? (
              <Bar data={barData} options={{
                ...chartOptions,
                scales: {
                  x: { grid: { display: false }, ticks: { color: "#7f91a1", font: { family: "Inter" } } },
                  y: { beginAtZero: true, ticks: { precision: 0, color: "#7f91a1" }, grid: { color: "rgba(151, 174, 193, .09)" } },
                },
              }} />
            ) : <EmptyState title="Chart will appear here">Run a local scan to view the severity overview.</EmptyState>}
          </div>
        </article>
      </section>

      <section className="panel recent-panel">
        <div className="panel-header">
          <div><h2>Recent activity</h2><p>Latest keyword matches detected in local mock sources</p></div>
          <button className="text-button" onClick={() => onNavigate("findings")}>View all <ArrowUpRight size={14} /></button>
        </div>
        {recent.length ? (
          <div className="table-scroll">
            <table>
              <thead><tr><th>KEYWORD</th><th>SOURCE</th><th>DETECTED</th><th>SEVERITY</th><th>STATUS</th></tr></thead>
              <tbody>
                {recent.map((item) => (
                  <tr key={item.id}>
                    <td><span className="keyword-cell">{item.keyword}</span></td>
                    <td className="muted-cell">{item.source}</td>
                    <td className="muted-cell"><Clock3 size={13} /> {formatDate(item.detected_at)}</td>
                    <td><span className={`severity severity-${item.severity}`}>{item.severity}</span></td>
                    <td><span className="status-pill"><span /> {item.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState title="Your activity feed is clear">New simulated matches will be listed here after a scan.</EmptyState>}
      </section>
    </>
  );
}

function ShieldIcon() {
  return <span className="shield-check">✓</span>;
}

