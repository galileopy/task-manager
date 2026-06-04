import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { notifyInboxChanged } from '../lib/events';

// Home view — get it out of your head. Posts to the inbox; React owns the input
// and the confirmation state (no manual DOM, no escape()).
export default function Capture() {
  const [value, setValue] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => () => clearTimeout(confirmTimer.current), []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const title = value.trim();
    if (!title) return;
    setError(null);
    try {
      await api.createTask({ title });
      notifyInboxChanged();
      setValue('');
      setConfirmed(true);
      clearTimeout(confirmTimer.current);
      confirmTimer.current = setTimeout(() => setConfirmed(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to capture');
    }
  }

  return (
    <div className="capture-wrap">
      <div className="eyebrow" style={{ marginBottom: 'var(--sp-3)' }}>
        Capture
      </div>
      <h1>Get it out of your head</h1>
      <p className="muted" style={{ marginBottom: 'var(--sp-7)' }}>
        Type anything and press <code>Enter</code>. It lands in your inbox to
        clarify later.
      </p>
      <form onSubmit={submit}>
        <input
          className="input capture-input"
          type="text"
          placeholder="What's on your mind?"
          autoComplete="off"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </form>
      {confirmed && (
        <div className="muted" style={{ marginTop: 'var(--sp-5)' }}>
          ✓ captured
        </div>
      )}
      {error && (
        <div className="muted" style={{ marginTop: 'var(--sp-5)', color: 'var(--warn)' }}>
          {error}
        </div>
      )}
    </div>
  );
}
