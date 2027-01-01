import { ShieldCheck } from "lucide-react";

export default function EmptyState({ title, children }) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><ShieldCheck size={22} /></div>
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  );
}
