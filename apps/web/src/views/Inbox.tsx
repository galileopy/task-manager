import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import AsyncResource from '../components/AsyncResource';
import ClarifyModal from '../components/ClarifyModal';
import EmptyState from '../components/EmptyState';
import List from '../components/List';
import Modal from '../components/Modal';
import TaskRow from '../components/TaskRow';
import { useAction, useToast } from '../components/Toast';
import { api } from '../lib/api';
import { notifyInboxChanged } from '../lib/events';
import { ageOf } from '../lib/format';
import { TASK_STATUS, type Task } from '../lib/types';

// Process — decide what each inbox item is. Clarify (modal), defer (modal), or
// drop. Supports the ?clarify=<id> deep link the command palette navigates to.
// Ported from public/views/inbox.js.
export default function Inbox() {
  const run = useAction();
  const [items, setItems] = useState<Task[] | null>(null);
  const [clarifying, setClarifying] = useState<Task | null>(null);
  const [deferring, setDeferring] = useState<Task | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  const load = useCallback(() => {
    api.inbox().then((r) => setItems(r.items));
  }, []);

  useEffect(() => load(), [load]);

  // Deep link: ?clarify=<id> opens the clarify modal directly (still in inbox).
  const clarifyId = searchParams.get('clarify');
  useEffect(() => {
    if (!clarifyId) return;
    api
      .task(clarifyId)
      .then((t) => {
        if (t.status === TASK_STATUS.inbox) setClarifying(t);
      })
      .catch(() => {
        /* unknown/old id — fall through and just clear the param */
      })
      .finally(() => setSearchParams({}, { replace: true }));
  }, [clarifyId, setSearchParams]);

  function reload() {
    load();
    notifyInboxChanged();
  }

  async function drop(t: Task) {
    if (!confirm(`Drop "${t.title}"?`)) return;
    if (await run(() => api.dropTask(t.id), 'Dropped', 'Drop failed')) reload();
  }

  return (
    <div>
      <div className="eyebrow">Process</div>
      <h1>Inbox</h1>
      <p className="muted" style={{ marginBottom: 'var(--sp-7)' }}>
        Decide what each item is. Clarify, defer, or drop.
      </p>

      <AsyncResource data={items}>
        {(items) => (
          <List
            items={items}
            empty={
              <EmptyState heading="Inbox is clear.">
                Capture something new from the Capture view.
              </EmptyState>
            }
          >
            {(t) => (
              <TaskRow key={t.id}>
                <TaskRow.Body>
                  <TaskRow.Title>{t.title}</TaskRow.Title>
                  <TaskRow.Meta>
                    <span>captured {t.created_at ? ageOf(t.created_at) : '—'} ago</span>
                  </TaskRow.Meta>
                </TaskRow.Body>
                <TaskRow.Actions>
                  <button className="btn sm" onClick={() => setClarifying(t)}>
                    Clarify
                  </button>
                  <button className="btn ghost sm" onClick={() => setDeferring(t)}>
                    Defer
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

      {clarifying && (
        <ClarifyModal
          task={clarifying}
          onClose={() => setClarifying(null)}
          onDone={reload}
        />
      )}
      {deferring && (
        <DeferModal task={deferring} onClose={() => setDeferring(null)} onDone={reload} />
      )}
    </div>
  );
}

function DeferModal({
  task,
  onClose,
  onDone,
}: {
  task: Task;
  onClose: () => void;
  onDone: () => void;
}) {
  const run = useAction();
  const toast = useToast();
  const [date, setDate] = useState('');

  async function submit() {
    if (!date) {
      toast('Pick a date', 'error');
      return;
    }
    const deferUntil = new Date(date).toISOString();
    if (await run(() => api.updateTask(task.id, { defer_until: deferUntil }), 'Deferred', 'Defer failed')) {
      onClose();
      onDone();
    }
  }

  return (
    <Modal
      title="Defer until…"
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn" onClick={submit}>
            Defer
          </button>
        </>
      }
    >
      <label className="field">
        <span className="lbl">Hide until</span>
        <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
    </Modal>
  );
}
