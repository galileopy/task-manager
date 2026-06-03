import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { api } from '../lib/api';
import { INBOX_CHANGED } from '../lib/events';
import CommandPalette from './CommandPalette';

// Ported from public/layout.js — same groups, now with clean SPA paths and an
// inbox badge driven by a live count.
const NAV: { group: string; items: { label: string; to: string; badge?: 'inbox' }[] }[] = [
  {
    group: 'Daily',
    items: [
      { label: 'Capture', to: '/' },
      { label: 'Today', to: '/today' },
      { label: 'Engage', to: '/ready' },
    ],
  },
  {
    group: 'Processing',
    items: [
      { label: 'Inbox', to: '/inbox', badge: 'inbox' },
      { label: 'Waiting', to: '/waiting' },
      { label: 'Tickler', to: '/tickler' },
    ],
  },
  {
    group: 'Organize',
    items: [
      { label: 'Projects', to: '/projects' },
      { label: 'Someday/Maybe', to: '/someday' },
    ],
  },
  { group: 'Reflect', items: [{ label: 'Weekly review', to: '/review' }] },
  { group: 'Setup', items: [{ label: 'Settings', to: '/settings' }] },
];

export default function Layout() {
  const [inboxCount, setInboxCount] = useState(0);

  const refresh = useCallback(() => {
    api
      .inbox()
      .then((r) => setInboxCount(r.count))
      .catch(() => setInboxCount(0));
  }, []);

  useEffect(() => {
    refresh();
    window.addEventListener(INBOX_CHANGED, refresh);
    return () => window.removeEventListener(INBOX_CHANGED, refresh);
  }, [refresh]);

  return (
    <div className="page">
      <main>
        <Outlet />
      </main>
      <aside>
        <div className="brand">Task Manager</div>
        <nav className="nav">
          {NAV.map((grp) => (
            <div key={grp.group}>
              <div className="nav-eyebrow">{grp.group}</div>
              {grp.items.map((it) => (
                <NavLink
                  key={it.to}
                  to={it.to}
                  end={it.to === '/'}
                  className={({ isActive }) => (isActive ? 'active' : '')}
                >
                  <span>{it.label}</span>
                  {it.badge === 'inbox' && inboxCount > 0 && (
                    <span className="badge">{inboxCount}</span>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div style={{ marginTop: 'var(--sp-7)', fontSize: 12, color: 'var(--muted)' }}>
          Press <code>⌘/Ctrl + .</code> for the command palette.
        </div>
      </aside>
      <CommandPalette />
    </div>
  );
}
