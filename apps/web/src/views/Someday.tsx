import { useCallback, useEffect, useState } from 'react';
import AsyncResource from '../components/AsyncResource';
import EmptyState from '../components/EmptyState';
import List from '../components/List';
import TaskRow from '../components/TaskRow';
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

      <AsyncResource data={items}>
        {(items) => (
          <List items={items} empty={<EmptyState heading="Empty." />}>
            {(t) => (
              <TaskRow key={t.id}>
                <TaskRow.Body>
                  <TaskRow.Title>{t.title}</TaskRow.Title>
                  <TaskRow.Meta>{t.created_at ? formatDate(t.created_at) : ''}</TaskRow.Meta>
                </TaskRow.Body>
                <TaskRow.Actions>
                  <button className="btn sm" onClick={() => promote(t)}>
                    Move to inbox
                  </button>
                  <button className="btn ghost sm" onClick={() => drop(t)}>
                    Drop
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
