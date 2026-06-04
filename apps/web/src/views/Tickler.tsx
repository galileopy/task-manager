import { useCallback, useEffect, useState } from 'react';
import AsyncResource from '../components/AsyncResource';
import EmptyState from '../components/EmptyState';
import List from '../components/List';
import TaskRow from '../components/TaskRow';
import { useAction } from '../components/Toast';
import { api } from '../lib/api';
import { formatDate } from '../lib/format';
import { TASK_STATUS, type Task } from '../lib/types';

// Tickler — tasks deferred to a future date, regardless of status. Surface one
// now to clear its defer_until. Ported from public/views/tickler.js.
export default function Tickler() {
  const run = useAction();
  const [items, setItems] = useState<Task[] | null>(null);

  const load = useCallback(() => {
    api.tasks({}).then((all) => {
      const now = new Date().toISOString();
      const upcoming = all
        .filter(
          (t) =>
            t.defer_until &&
            t.defer_until > now &&
            t.status !== TASK_STATUS.done &&
            t.status !== TASK_STATUS.dropped,
        )
        .sort((a, b) => (a.defer_until ?? '').localeCompare(b.defer_until ?? ''));
      setItems(upcoming);
    });
  }, []);

  useEffect(() => load(), [load]);

  async function surface(t: Task) {
    if (await run(() => api.updateTask(t.id, { defer_until: '' }), 'Surfaced')) load();
  }

  return (
    <div>
      <div className="eyebrow">Processing</div>
      <h1>Tickler</h1>

      <AsyncResource data={items}>
        {(items) => (
          <List
            items={items}
            empty={
              <EmptyState heading="Nothing scheduled.">
                Defer a task from its row to add it here.
              </EmptyState>
            }
          >
            {(t) => (
              <TaskRow key={t.id}>
                <TaskRow.Body>
                  <TaskRow.Title>{t.title}</TaskRow.Title>
                  <TaskRow.Meta>
                    <span className="pill info">
                      returns {t.defer_until ? formatDate(t.defer_until) : '—'}
                    </span>
                    <span className="muted">→ {t.status}</span>
                  </TaskRow.Meta>
                </TaskRow.Body>
                <TaskRow.Actions>
                  <button className="btn ghost sm" onClick={() => surface(t)}>
                    Surface now
                  </button>
                </TaskRow.Actions>
              </TaskRow>
            )}
          </List>
        )}
      </AsyncResource>
    </div>
  );
}
