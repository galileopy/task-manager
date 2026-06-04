import { useCallback, useEffect, useState } from 'react';
import { useAction, useToast } from '../components/Toast';
import { api } from '../lib/api';
import type { Context, Settings as SettingsData } from '../lib/types';

// Settings — manage contexts (add/archive/restore), aging thresholds for the
// weekly review, and the default context. Ported from public/views/settings.js.
export default function Settings() {
  const toast = useToast();
  const [contexts, setContexts] = useState<Context[]>([]);
  const [activeContexts, setActiveContexts] = useState<Context[]>([]);
  const [settings, setSettings] = useState<SettingsData | null>(null);

  // Non-async so callers (effect, onChanged) can treat it as fire-and-forget;
  // failures are surfaced here rather than bubbling into an unhandled rejection.
  const reload = useCallback(() => {
    Promise.all([api.contexts(), api.contexts(true), api.settings()])
      .then(([all, active, s]) => {
        setContexts(all);
        setActiveContexts(active);
        setSettings(s);
      })
      .catch(() => toast('Failed to load settings', 'error'));
  }, [toast]);

  useEffect(() => {
    reload();
  }, [reload]);

  return (
    <div>
      <div className="eyebrow">Setup</div>
      <h1>Settings</h1>

      <ContextsSection contexts={contexts} onChanged={reload} />
      {settings && <ThresholdsSection settings={settings} />}
      {settings && (
        <DefaultContextSection
          contexts={activeContexts}
          current={settings.default_context || ''}
        />
      )}
    </div>
  );
}

function ContextsSection({
  contexts,
  onChanged,
}: {
  contexts: Context[];
  onChanged: () => void;
}) {
  const run = useAction();
  const toast = useToast();
  const [label, setLabel] = useState('');

  async function add() {
    if (!label.trim()) {
      toast('Label required', 'error');
      return;
    }
    if (await run(() => api.createContext({ label: label.trim() }), 'Added')) {
      setLabel('');
      onChanged();
    }
  }

  async function toggleArchive(c: Context, archive: boolean) {
    if (await run(() => api.updateContext(c.id, { archived: archive }), 'Saved')) onChanged();
  }

  return (
    <section className="section">
      <header>
        <h2>Contexts</h2>
      </header>
      <p className="muted">
        Your context list. Archived contexts stay on existing tasks but disappear from the clarify
        form.
      </p>

      <div className="card">
        <header>
          <span className="title">Add a context</span>
        </header>
        <div className="body">
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label className="field" style={{ margin: 0 }}>
              <span className="lbl">Label</span>
              <input
                className="input"
                placeholder="@laptop"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && add()}
              />
            </label>
            <button className="btn" onClick={add}>
              Add
            </button>
          </div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Label</th>
            <th>Order</th>
            <th>State</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {contexts.map((c) => {
            const archived = !!c.archived_at;
            return (
              <tr key={c.id}>
                <td>
                  <span className={`pill ${archived ? 'warning' : ''}`}>{c.label}</span>
                </td>
                <td>{c.sort_order}</td>
                <td>{archived ? <span className="muted">archived</span> : 'active'}</td>
                <td className="right">
                  <button className="btn ghost sm" onClick={() => toggleArchive(c, !archived)}>
                    {archived ? 'Restore' : 'Archive'}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function ThresholdsSection({ settings }: { settings: SettingsData }) {
  const run = useAction();
  const [inbox, setInbox] = useState(String(settings.aging_inbox_days ?? 7));
  const [waiting, setWaiting] = useState(String(settings.aging_waiting_days ?? 14));
  const [someday, setSomeday] = useState(String(settings.aging_someday_days ?? 30));

  function save() {
    run(
      () =>
        api.updateSettings({
          aging_inbox_days: Number(inbox),
          aging_waiting_days: Number(waiting),
          aging_someday_days: Number(someday),
        }),
      'Thresholds saved',
    );
  }

  return (
    <section className="section">
      <header>
        <h2>Aging thresholds</h2>
      </header>
      <p className="muted">When tasks should surface in the weekly review.</p>
      <div className="card">
        <div className="body">
          <div className="row">
            <label className="field">
              <span className="lbl">Inbox (days)</span>
              <input
                className="input"
                type="number"
                min="1"
                value={inbox}
                onChange={(e) => setInbox(e.target.value)}
              />
            </label>
            <label className="field">
              <span className="lbl">Waiting (days)</span>
              <input
                className="input"
                type="number"
                min="1"
                value={waiting}
                onChange={(e) => setWaiting(e.target.value)}
              />
            </label>
            <label className="field">
              <span className="lbl">Someday (days)</span>
              <input
                className="input"
                type="number"
                min="1"
                value={someday}
                onChange={(e) => setSomeday(e.target.value)}
              />
            </label>
          </div>
        </div>
        <div className="actions">
          <button className="btn" onClick={save}>
            Save thresholds
          </button>
        </div>
      </div>
    </section>
  );
}

function DefaultContextSection({
  contexts,
  current,
}: {
  contexts: Context[];
  current: string;
}) {
  const run = useAction();
  const [value, setValue] = useState(current);

  function save() {
    run(() => api.updateSettings({ default_context: value }), 'Default saved');
  }

  return (
    <section className="section">
      <header>
        <h2>Default context</h2>
      </header>
      <p className="muted">Used by Today's "Ready" list.</p>
      <div className="card">
        <div className="body">
          <label className="field">
            <span className="lbl">Default context</span>
            <select className="input" value={value} onChange={(e) => setValue(e.target.value)}>
              <option value="">— none —</option>
              {contexts.map((c) => (
                <option key={c.id} value={c.label}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="actions">
          <button className="btn" onClick={save}>
            Save default
          </button>
        </div>
      </div>
    </section>
  );
}
