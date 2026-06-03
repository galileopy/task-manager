import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Task, TodayResponse } from '../lib/types';

// Demo view proving live data flows through the dev proxy. A full port (with the
// row template, toasts, etc.) lands in Phase 4.
function TaskRow({ t, onDone }: { t: Task; onDone: () => void }) {
  return (
    <div
      className="task-row"
      style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--sp-4)', padding: 'var(--sp-2) 0' }}
    >
      <div>
        <div className="t-title">{t.title}</div>
        <div className="t-meta" style={{ display: 'flex', gap: 'var(--sp-2)', marginTop: 2 }}>
          {t.context && <span className="pill info">{t.context}</span>}
          {t.energy && <span className="pill">{t.energy} energy</span>}
          {t.time_estimate_minutes && <span className="muted">{t.time_estimate_minutes}m</span>}
          {t.due_at && (
            <span className="pill warn">due {new Date(t.due_at).toLocaleDateString()}</span>
          )}
        </div>
      </div>
      <button className="btn ghost sm" onClick={() => api.completeTask(t.id).then(onDone)}>
        Done
      </button>
    </div>
  );
}

export default function Today() {
  const [data, setData] = useState<TodayResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .today()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'));
  }, []);

  useEffect(() => load(), [load]);

  if (error) return <p className="muted" style={{ color: 'var(--warn)' }}>{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;

  return (
    <div>
      <div className="eyebrow">Today</div>
      <h1>Today</h1>
      <div className="card" style={{ marginBottom: 'var(--sp-7)' }}>
        <div className="body" style={{ display: 'flex', gap: 'var(--sp-8)', flexWrap: 'wrap' }}>
          <Stat label="Inbox" value={data.inbox_count} />
          <Stat label="Ready" value={data.ready.length} />
          <Stat label="Overdue" value={data.overdue.length} warn />
        </div>
      </div>

      <h2>Overdue</h2>
      {data.overdue.length === 0 ? (
        <div className="muted">Nothing overdue.</div>
      ) : (
        data.overdue.map((t) => <TaskRow key={t.id} t={t} onDone={load} />)
      )}

      <h2 style={{ marginTop: 'var(--sp-7)' }}>Ready</h2>
      {data.ready.length === 0 ? (
        <div className="muted">No ready actions. Consider clarifying inbox items.</div>
      ) : (
        data.ready.map((t) => <TaskRow key={t.id} t={t} onDone={load} />)
      )}
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div>
      <div className="eyebrow">{label}</div>
      <div style={{ fontSize: 28, fontWeight: 600, color: warn ? 'var(--warn)' : 'var(--strong)' }}>
        {value}
      </div>
    </div>
  );
}
