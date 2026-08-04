export const commands = [
  { label: 'Dashboard', href: '/', keywords: ['home', 'dashboard', 'current tasks', 'back'] },
  { label: 'Capture', href: '/capture.html', keywords: ['capture', 'inbox count'] },
  { label: 'Clarify next inbox item', href: '/inbox.html?autoclarify=1', keywords: ['clarify', 'inbox'] },
  { label: 'Inbox', href: '/inbox.html', keywords: ['inbox', 'process'] },
  { label: 'Today', href: '/today.html', keywords: ['today', 'daily check-in', 'overdue'] },
  { label: 'Ready', href: '/ready.html', keywords: ['engage', 'ready', 'context'] },
  { label: 'Projects', href: '/projects.html', keywords: ['projects', 'stuck'] },
  { label: 'Waiting on', href: '/waiting.html', keywords: ['waiting', 'blocked'] },
  { label: 'Someday / Maybe', href: '/someday.html', keywords: ['someday', 'maybe'] },
  { label: 'Tickler', href: '/tickler.html', keywords: ['deferred', 'tickler'] },
  { label: 'Done', href: '/done.html', keywords: ['done', 'completed', 'archive', 'finished'] },
  { label: 'Weekly review', href: '/weekly-review.html', keywords: ['review', 'weekly', 'wizard'] },
  { label: 'Settings', href: '/settings.html', keywords: ['settings', 'contexts', 'thresholds'] },
];

export function hotkeyLabel() {
  return navigator.platform.includes('Mac') ? 'Cmd+.' : 'Ctrl+.';
}
