import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useToast } from './Toast';

// Cmd/Ctrl+. opens a fuzzy command list; arrows + Enter navigate. Ported from
// public/palette.js + commands.js, using SPA paths and the router instead of
// window.location. The "clarify-first" action jumps to the first inbox item.
interface Command {
  label: string;
  keywords?: string;
  to?: string;
  action?: 'clarify-first';
}

const COMMANDS: Command[] = [
  { label: 'Capture', keywords: 'new task add', to: '/' },
  { label: 'Inbox', keywords: 'clarify pending', to: '/inbox' },
  { label: 'Today', keywords: 'daily check-in overdue', to: '/today' },
  { label: 'Engage — Ready actions', keywords: 'next available context energy', to: '/ready' },
  { label: 'Projects', keywords: 'project list stuck', to: '/projects' },
  { label: 'Waiting on', keywords: 'blocked delegated', to: '/waiting' },
  { label: 'Someday/Maybe', keywords: 'backlog later', to: '/someday' },
  { label: 'Tickler', keywords: 'deferred defer', to: '/tickler' },
  { label: 'Weekly review', keywords: 'review wizard get clear current creative', to: '/review' },
  { label: 'Settings — Contexts', keywords: 'configure contexts thresholds', to: '/settings' },
  { label: 'Clarify next inbox item', keywords: 'inbox first', action: 'clarify-first' },
];

export default function CommandPalette() {
  const navigate = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COMMANDS;
    return COMMANDS.filter((c) =>
      `${c.label} ${c.keywords || ''}`.toLowerCase().includes(q),
    );
  }, [query]);

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const isMac = navigator.platform.toLowerCase().includes('mac');
      const mod = isMac ? e.metaKey : e.ctrlKey;
      if (mod && e.key === '.') {
        e.preventDefault();
        setQuery('');
        setActive(0);
        setOpen(true);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function run(cmd: Command) {
    if (cmd.action === 'clarify-first') {
      close();
      try {
        const inbox = await api.inbox();
        if (inbox.items.length === 0) {
          toast('Inbox is empty');
          return;
        }
        navigate(`/inbox?clarify=${encodeURIComponent(inbox.items[0].id)}`);
      } catch (e) {
        toast(e instanceof Error ? e.message : 'Failed to load inbox', 'error');
      }
      return;
    }
    if (cmd.to) {
      close();
      navigate(cmd.to);
    }
  }

  function onInputKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length) setActive((a) => (a + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length) setActive((a) => (a - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const cmd = filtered[Math.min(active, filtered.length - 1)];
      if (cmd) run(cmd);
    }
  }

  if (!open) return null;

  const activeIdx = Math.min(active, Math.max(0, filtered.length - 1));

  return (
    <div
      className="palette-overlay"
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div className="palette" role="dialog" aria-label="Command palette">
        <input
          className="input"
          type="text"
          placeholder="Type a command…"
          autoComplete="off"
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onInputKey}
        />
        <ul>
          {filtered.length === 0 ? (
            <li className="empty">no matches</li>
          ) : (
            filtered.map((c, i) => (
              <li
                key={c.label}
                className={i === activeIdx ? 'active' : ''}
                onMouseEnter={() => setActive(i)}
                onClick={() => run(c)}
              >
                <span>{c.label}</span>
                <small>{c.to || c.action || ''}</small>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
