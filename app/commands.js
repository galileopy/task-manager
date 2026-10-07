// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Every navigable destination, in one list: the command palette searches it
// flat, and the sidebar "Go to" nav renders it grouped by `group` (see
// GROUPS below and mountAsideNav in base.js).
//
// `overview` holds the two whole-store views: the dashboard (every task) and
// the Flow board (every agent-dispatched ticket). `catalog` names the scoped
// pages built on the shared catalog table — the dashboard's filterable row/menu
// control (app/src/Catalog.elm + CatalogTable.elm). The rest of the nav is
// workflow steps and setup, which behave differently and read as their own group.
export const GROUPS = [
  { id: 'overview', label: 'Overview' },
  { id: 'catalog', label: 'Catalog' },
  { id: 'workflow', label: 'Workflow' },
  { id: 'setup', label: 'Setup' },
];

export const commands = [
  { group: 'overview', label: 'Dashboard', href: '/', keywords: ['home', 'dashboard', 'current tasks', 'back'] },
  { group: 'overview', label: 'Flow', href: '/flow.html', keywords: ['flow', 'board', 'stages', 'dispatched', 'tickets'] },
  { group: 'catalog', label: 'Today', href: '/today.html', keywords: ['today', 'daily check-in', 'overdue'] },
  { group: 'catalog', label: 'Ready', href: '/ready.html', keywords: ['engage', 'ready', 'context'] },
  { group: 'catalog', label: 'Waiting on', href: '/waiting.html', keywords: ['waiting', 'blocked'] },
  { group: 'catalog', label: 'Someday / Maybe', href: '/someday.html', keywords: ['someday', 'maybe'] },
  { group: 'catalog', label: 'Reference', href: '/reference.html', keywords: ['reference', 'cards', 'links'] },
  { group: 'catalog', label: 'Tickler', href: '/tickler.html', keywords: ['deferred', 'tickler'] },
  { group: 'catalog', label: 'Done', href: '/done.html', keywords: ['done', 'completed', 'archive', 'finished'] },
  { group: 'workflow', label: 'Capture', href: '/capture.html', keywords: ['capture', 'inbox count'] },
  { group: 'workflow', label: 'Clarify next inbox item', href: '/inbox.html?autoclarify=1', keywords: ['clarify', 'inbox'] },
  { group: 'workflow', label: 'Inbox', href: '/inbox.html', keywords: ['inbox', 'process'] },
  { group: 'workflow', label: 'Projects', href: '/projects.html', keywords: ['projects', 'stuck'] },
  { group: 'workflow', label: 'Weekly review', href: '/weekly-review.html', keywords: ['review', 'weekly', 'wizard'] },
  { group: 'setup', label: 'Settings', href: '/settings.html', keywords: ['settings', 'contexts', 'thresholds'] },
];

export function hotkeyLabel() {
  return navigator.platform.includes('Mac') ? 'Cmd+.' : 'Ctrl+.';
}
