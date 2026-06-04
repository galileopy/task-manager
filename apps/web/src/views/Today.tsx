import { useCallback, useEffect, useState } from 'react';
import AsyncResource from '../components/AsyncResource';
import List from '../components/List';
import TaskRow from '../components/TaskRow';
import { useAction } from '../components/Toast';
import { api } from '../lib/api';
import { formatDate } from '../lib/format';
import type { Task, TodayResponse } from '../lib/types';

// The day's posture: inbox/ready/overdue counts, plus the overdue and ready lists.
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

  if (error)
    return (
      <p className="muted" style={{ color: 'var(--warn)' }}>
        {error}
      </p>
    );

  return (
    <AsyncResource data={data}>
      {(data) => (
        <div>
          <div className="eyebrow">Today</div>
          <h1>Today</h1>
          <div className="card" style={{ marginBottom: 'var(--sp-7)' }}>
            <div
              className="body"
              style={{ display: 'flex', gap: 'var(--sp-8)', flexWrap: 'wrap' }}
            >
              <Stat label="Inbox" value={data.inbox_count} />
              <Stat label="Ready" value={data.ready.length} />
              <Stat label="Overdue" value={data.overdue.length} warn />
            </div>
          </div>

          <h2>Overdue</h2>
          <List items={data.overdue} empty={<div className="muted">Nothing overdue.</div>}>
            {(t) => <TodayTaskRow key={t.id} task={t} onDone={load} />}
          </List>

          <h2 style={{ marginTop: 'var(--sp-7)' }}>Ready</h2>
          <List
            items={data.ready}
            empty={
              <div className="muted">No ready actions. Consider clarifying inbox items.</div>
            }
          >
            {(t) => <TodayTaskRow key={t.id} task={t} onDone={load} />}
          </List>
        </div>
      )}
    </AsyncResource>
  );
}

function TodayTaskRow({ task: t, onDone }: { task: Task; onDone: () => void }) {
  const run = useAction();

  async function complete() {
    if (await run(() => api.completeTask(t.id), 'Done.')) onDone();
  }

  return (
    <TaskRow>
      <TaskRow.Body>
        <TaskRow.Title>{t.title}</TaskRow.Title>
        <TaskRow.Meta>
          {t.context && <span className="pill info">{t.context}</span>}
          {t.energy && <span className="pill">{t.energy} energy</span>}
          {t.time_estimate_minutes && <span className="muted">{t.time_estimate_minutes}m</span>}
          {t.due_at && <span className="pill warn">due {formatDate(t.due_at)}</span>}
        </TaskRow.Meta>
      </TaskRow.Body>
      <TaskRow.Actions>
        <button className="btn ghost sm" onClick={complete}>
          Done
        </button>
      </TaskRow.Actions>
    </TaskRow>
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
