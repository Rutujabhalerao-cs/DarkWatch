import { useState } from "react";
import { Check, Pencil, Plus, Search, Tag, Trash2, X } from "lucide-react";
import EmptyState from "../components/EmptyState.jsx";

export default function KeywordsPage({ keywords, onAdd, onEdit, onToggle, onDelete, busy }) {
  const [value, setValue] = useState("");
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const visible = keywords.filter((keyword) =>
    keyword.value.toLowerCase().includes(filter.trim().toLowerCase()),
  );

  async function submit(event) {
    event.preventDefault();
    const nextValue = value.trim();
    if (!nextValue || nextValue.length > 100 || /[\u0000-\u001f\u007f]/.test(nextValue)) {
      setSuccess("");
      setError("Enter a keyword between 1 and 100 characters without control characters.");
      return;
    }

    setError("");
    setSuccess("");
    setAdding(true);
    try {
      await onAdd(nextValue);
      setValue("");
      setSuccess(`"${nextValue}" was added to monitoring.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setAdding(false);
    }
  }

  async function toggle(keyword) {
    setError("");
    setSuccess("");
    try {
      await onToggle(keyword);
      setSuccess(`${keyword.value} monitoring was ${keyword.enabled ? "paused" : "enabled"}.`);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function remove(keyword) {
    setError("");
    setSuccess("");
    try {
      await onDelete(keyword);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  function startEditing(keyword) {
    setError("");
    setSuccess("");
    setEditingId(keyword.id);
    setEditValue(keyword.value);
  }

  async function saveEdit(keyword) {
    const nextValue = editValue.trim();
    if (!nextValue || nextValue.length > 100) {
      setError("Enter a keyword between 1 and 100 characters.");
      return;
    }
    setError("");
    setSavingEdit(true);
    try {
      await onEdit(keyword, nextValue);
      setEditingId(null);
      setEditValue("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <div className="page-stack">
      <section className="panel keyword-add-panel">
        <div className="section-title"><div className="section-icon cyan"><Tag size={18} /></div><div><h2>Add a monitoring keyword</h2><p>Use a brand name, project name, or other authorized term.</p></div></div>
        <form className="add-keyword-form" onSubmit={submit}>
          <input
            aria-label="Keyword"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setError("");
              setSuccess("");
            }}
            placeholder="e.g. Acme Corporation"
            maxLength={100}
            required
          />
          <button className="button button-primary" disabled={busy || adding}>
            <Plus size={16} /> {adding ? "Adding…" : "Add keyword"}
          </button>
        </form>
        <div className="form-hint">Up to 100 characters. Only terms you are authorized to monitor should be added.</div>
        {error && <div className="inline-error" role="alert">{error}</div>}
        {success && <div className="inline-success" role="status">{success}</div>}
      </section>

      <section className="panel keyword-list-panel">
        <div className="panel-header">
          <div><h2>Monitored keywords <span className="count-badge">{keywords.length}</span></h2><p>Enable or pause terms without removing them.</p></div>
          <label className="table-search"><Search size={15} /><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter keywords" /></label>
        </div>
        {busy ? (
          <div className="keyword-list-loading" role="status">Loading monitored keywords…</div>
        ) : visible.length ? (
          <div className="keyword-list">
            {visible.map((keyword) => (
              <div className="keyword-row" key={keyword.id}>
                <div className="keyword-tag-icon"><Tag size={16} /></div>
                {editingId === keyword.id ? (
                  <div className="keyword-edit-form">
                    <input
                      aria-label={`Edit ${keyword.value}`}
                      value={editValue}
                      onChange={(event) => setEditValue(event.target.value)}
                      maxLength={100}
                      autoFocus
                    />
                    <button className="icon-button" onClick={() => saveEdit(keyword)} disabled={savingEdit} aria-label={`Save ${keyword.value}`}>
                      <Check size={16} />
                    </button>
                    <button className="icon-button" onClick={() => setEditingId(null)} disabled={savingEdit} aria-label="Cancel edit">
                      <X size={16} />
                    </button>
                  </div>
                ) : (
                  <div className="keyword-info"><strong>{keyword.value}</strong><span>Added {new Date(keyword.created_at).toLocaleDateString()}</span></div>
                )}
                <span className={`monitor-state ${keyword.enabled ? "monitor-on" : ""}`}>{keyword.enabled ? "Monitoring" : "Paused"}</span>
                <button className={`toggle ${keyword.enabled ? "toggle-on" : ""}`} onClick={() => toggle(keyword)} role="switch" aria-checked={keyword.enabled} aria-label={`${keyword.enabled ? "Pause" : "Enable"} ${keyword.value}`} />
                {editingId !== keyword.id && (
                  <button className="icon-button" onClick={() => startEditing(keyword)} aria-label={`Edit ${keyword.value}`}>
                    <Pencil size={15} />
                  </button>
                )}
                <button className="icon-button delete-button" onClick={() => remove(keyword)} aria-label={`Delete ${keyword.value}`}><Trash2 size={16} /></button>
              </div>
            ))}
          </div>
        ) : <EmptyState title={filter ? "No matching keywords" : "No keywords added"}>{filter ? "Try another search term." : "Add your first authorized term above, then run a local simulation."}</EmptyState>}
      </section>
    </div>
  );
}
