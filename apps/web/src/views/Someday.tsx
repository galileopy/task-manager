import { useCallback, useEffect, useState } from 'react';
import EmptyState from '../components/EmptyState';
import { useAction } from '../components/Toast';
import { api } from '../lib/api';
import { notifyInboxChanged } from '../lib/events';
import { formatDate } from '../lib/format';
import { TASK_STATUS, type Task } from '../lib/types';

// Someday/Maybe — the backlog. Promote an item back to the inbox or drop it.
// Ported from public/views/someday.js.
export default function Someday() {
  const run = useAction();
  const [items, setItems] = useState<Task[] | null>(null);

  const load = useCallback(() => {
    api.tasks({ status: TASK_STATUS.someday }).then(setItems);
  }, []);

  useEffect(() => load(), [load]);

  async function promote(t: Task) {
    if (await run(() => api.updateTask(t.id, { status: TASK_STATUS.inbox }), 'Promoted')) {
      notifyInboxChanged();
      load();
    }
  }

  async function drop(t: Task) {
    if (!confirm(`Drop "${t.title}"?`)) return;
    if (await run(() => api.dropTask(t.id), 'Dropped')) load();
  }

  return (
    <div>
      <div className="eyebrow">Organize</div>
      <h1>Someday/Maybe</h1>

      {items === null ? (
        <p className="muted">Loading…</p>
      ) : items.length === 0 ? (
        <EmptyState heading="Empty." />
      ) : (
        items.map((t) => (
          <div className="task-row" key={t.id}>
            <div className="grow">
              <div className="t-title">{t.title}</div>
              <div className="t-meta muted">{t.created_at ? formatDate(t.created_at) : ''}</div>
            </div>
            <div className="t-actions">
              <button className="btn sm" onClick={() => promote(t)}>
                Move to inbox
              </button>
              <button className="btn ghost sm" onClick={() => drop(t)}>
                Drop
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
