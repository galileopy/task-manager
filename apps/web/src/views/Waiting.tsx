import { useCallback, useEffect, useState } from 'react';
import AsyncResource from '../components/AsyncResource';
import EmptyState from '../components/EmptyState';
import List from '../components/List';
import TaskRow from '../components/TaskRow';
import { useAction } from '../components/Toast';
import { api } from '../lib/api';
import { notifyInboxChanged } from '../lib/events';
import { ageOf } from '../lib/format';
import { TASK_STATUS, type Task } from '../lib/types';

// Waiting — items blocked on someone/something else. Complete them, or move
// back to the inbox to re-decide. Ported from public/views/waiting.js.
export default function Waiting() {
  const run = useAction();
  const [items, setItems] = useState<Task[] | null>(null);

  const load = useCallback(() => {
    api.tasks({ status: TASK_STATUS.waiting }).then(setItems);
  }, []);

  useEffect(() => load(), [load]);

  async function complete(t: Task) {
    if (await run(() => api.completeTask(t.id), 'Done.')) load();
  }

  async function backToInbox(t: Task) {
    if (await run(() => api.updateTask(t.id, { status: TASK_STATUS.inbox }), 'Back in inbox')) {
      notifyInboxChanged();
      load();
    }
  }

  return (
    <div>
      <div className="eyebrow">Processing</div>
      <h1>Waiting</h1>

      <AsyncResource data={items}>
        {(items) => (
          <List items={items} empty={<EmptyState heading="Nothing waiting." />}>
            {(t) => (
              <TaskRow key={t.id}>
                <TaskRow.Body>
                  <TaskRow.Title>{t.title}</TaskRow.Title>
                  <TaskRow.Meta>
                    <span className="pill warning">{t.waiting_on || '—'}</span>
                    <span className="muted">
                      aging {t.created_at ? ageOf(t.created_at) : '—'}
                    </span>
                  </TaskRow.Meta>
                </TaskRow.Body>
                <TaskRow.Actions>
                  <button className="btn success sm" onClick={() => complete(t)}>
                    Done
                  </button>
                  <button className="btn ghost sm" onClick={() => backToInbox(t)}>
                    Move to inbox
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
