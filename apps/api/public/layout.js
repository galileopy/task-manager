import { api } from './api.js';
import { attachPaletteHotkey, openPalette } from './palette.js';

const NAV = [
  { group: 'Daily',     items: [
    { label: 'Capture',  href: '/' },
    { label: 'Today',    href: '/today.html' },
    { label: 'Engage',   href: '/ready.html' },
  ]},
  { group: 'Processing', items: [
    { label: 'Inbox',    href: '/inbox.html', badgeKey: 'inbox' },
    { label: 'Waiting',  href: '/waiting.html' },
    { label: 'Tickler',  href: '/tickler.html' },
  ]},
  { group: 'Organize',   items: [
    { label: 'Projects',     href: '/projects.html' },
    { label: 'Someday/Maybe', href: '/someday.html' },
  ]},
  { group: 'Reflect',    items: [
    { label: 'Weekly review', href: '/review.html' },
  ]},
  { group: 'Setup',      items: [
    { label: 'Settings', href: '/settings.html' },
  ]},
];

export async function mountLayout({ active }) {
  attachPaletteHotkey();
  window.addEventListener('palette-flash', (e) => {
    import('./api.js').then(m => m.flash(e.detail.message, e.detail.kind));
  });

  const aside = document.querySelector('aside');
  if (!aside) return;

  let inboxCount = 0;
  try {
    const inbox = await api.inbox();
    inboxCount = inbox.count;
  } catch {}

  const current = location.pathname === '/index.html' ? '/' : location.pathname;
  const html = [`<div class="brand">Task Manager</div>`, `<nav class="nav">`];
  for (const grp of NAV) {
    html.push(`<div class="nav-eyebrow">${grp.group}</div>`);
    for (const it of grp.items) {
      const isActive = active ? active === it.href : (current === it.href);
      const badge = it.badgeKey === 'inbox' && inboxCount > 0 ? `<span class="badge">${inboxCount}</span>` : '';
      html.push(`<a class="${isActive ? 'active' : ''}" href="${it.href}"><span>${it.label}</span>${badge}</a>`);
    }
  }
  html.push(`</nav>`);
  html.push(`<div style="margin-top: var(--sp-7); font-size: 12px; color: var(--muted);">Press <code>⌘.</code> / <code>Ctrl.</code> for the command palette.</div>`);
  aside.innerHTML = html.join('');
}
