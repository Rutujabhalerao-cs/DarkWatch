import { ArrowUpRight } from "lucide-react";

export default function StatCard({ label, value, detail, icon: Icon, tone = "green" }) {
  return (
    <article className="stat-card">
      <div className={`stat-icon stat-icon-${tone}`}><Icon size={19} strokeWidth={1.8} /></div>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value ?? "—"}</div>
      <div className="stat-detail">{detail}<ArrowUpRight size={13} /></div>
    </article>
  );
}
