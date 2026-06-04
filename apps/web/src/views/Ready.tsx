import { useCallback, useEffect, useState } from 'react';
import AsyncResource from '../components/AsyncResource';
import EmptyState from '../components/EmptyState';
import List from '../components/List';
import TaskRow from '../components/TaskRow';
import { useAction } from '../components/Toast';
import { api } from '../lib/api';
import { ENERGY_LEVELS, type Context, type Task } from '../lib/types';

// Engage — "what can I do right now?" Filters ready next-actions by context,
// max energy, and max minutes, then completes them. Ported from public/views/ready.js.
export default function Ready() {
  const run = useAction();
  const [contexts, setContexts] = useState<Context[]>([]);
  const [context, setContext] = useState('');
  const [maxEnergy, setMaxEnergy] = useState('');
  const [maxMinutes, setMaxMinutes] = useState('');
  const [items, setItems] = useState<Task[] | null>(null);

  const load = useCallback(() => {
    api
      .ready({
        context: context || undefined,
        max_energy: maxEnergy || undefined,
        max_minutes: maxMinutes || undefined,
      })
      .then(setItems);
  }, [context, maxEnergy, maxMinutes]);

  useEffect(() => {
    api.contexts(true).then(setContexts);
  }, []);

  // Reload whenever the context/energy selects change (the minutes input applies
  // on the Filter button, matching the original).
  useEffect(() => load(), [context, maxEnergy]); // eslint-disable-line react-hooks/exhaustive-deps

  async function complete(t: Task) {
    if (await run(() => api.completeTask(t.id), 'Done.')) load();
  }

  return (
    <div>
      <div className="eyebrow">Engage</div>
      <h1>Ready</h1>
      <p className="muted">What can I do right now?</p>

      <div className="toolbar">
        <label className="field" style={{ margin: 0 }}>
          <span className="lbl">Context</span>
          <select className="input" value={context} onChange={(e) => setContext(e.target.value)}>
            <option value="">— any —</option>
            {contexts.map((c) => (
              <option key={c.id} value={c.label}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field" style={{ margin: 0 }}>
          <span className="lbl">Max energy</span>
          <select className="input" value={maxEnergy} onChange={(e) => setMaxEnergy(e.target.value)}>
            <option value="">—</option>
            {ENERGY_LEVELS.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
        </label>
        <label className="field" style={{ margin: 0 }}>
          <span className="lbl">Max minutes</span>
          <input
            className="input"
            type="number"
            min="1"
            placeholder="—"
            value={maxMinutes}
            onChange={(e) => setMaxMinutes(e.target.value)}
          />
        </label>
        <div className="spacer" />
        <button className="btn" onClick={load}>
          Filter
        </button>
      </div>

      <AsyncResource data={items}>
        {(items) => (
          <List
            items={items}
            empty={
              <EmptyState heading="Nothing matches.">
                Loosen filters or clarify more inbox items.
              </EmptyState>
            }
          >
            {(t) => (
              <TaskRow key={t.id}>
                <TaskRow.Body>
                  <TaskRow.Title>{t.title}</TaskRow.Title>
                  <TaskRow.Meta>
                    {t.context && <span className="pill info">{t.context}</span>}
                    {t.energy && <span className="pill">{t.energy}</span>}
                    {t.time_estimate_minutes && (
                      <span className="muted">{t.time_estimate_minutes}m</span>
                    )}
                  </TaskRow.Meta>
                </TaskRow.Body>
                <TaskRow.Actions>
                  <button className="btn success sm" onClick={() => complete(t)}>
                    Done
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
