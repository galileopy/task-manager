// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { commands, GROUPS, hotkeyLabel } from './commands.js';
import { api } from './api.js';

const HIDDEN_CLASS = 'hidden';

let paletteMounted = false;
let paletteElements = null;
let filteredCommands = [...commands];
let activeIndex = 0;

function ensurePalette() {
  if (paletteMounted) {
    return;
  }

  const overlay = buildPaletteOverlay();
  document.body.appendChild(overlay);
  paletteElements = collectPaletteElements(overlay);

  wirePaletteControls(overlay);
  window.addEventListener('keydown', handlePaletteKeydown);

  paletteMounted = true;
}

function buildPaletteOverlay() {
  const overlay = document.createElement('div');
  overlay.className = 'command-palette';
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="palette-panel" role="dialog" aria-modal="true" aria-label="Command palette">
      <div class="toolbar grow">
        <input class="input js-palette-input" type="text" placeholder="Type a command" />
        <button class="btn ghost js-close-palette" type="button">Close</button>
      </div>
      <div class="palette-list js-palette-list"></div>
      <div class="palette-empty js-palette-empty ${HIDDEN_CLASS}">no matches</div>
    </div>
  `;
  return overlay;
}

function collectPaletteElements(overlay) {
  return {
    overlay,
    input: overlay.querySelector('.js-palette-input'),
    list: overlay.querySelector('.js-palette-list'),
    empty: overlay.querySelector('.js-palette-empty'),
    close: overlay.querySelector('.js-close-palette'),
  };
}

function wirePaletteControls(overlay) {
  paletteElements.input.addEventListener('input', renderPalette);
  paletteElements.close.addEventListener('click', closePalette);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) {
      closePalette();
    }
  });
}

function handlePaletteKeydown(event) {
  const modifierPressed = navigator.platform.includes('Mac') ? event.metaKey : event.ctrlKey;
  if (modifierPressed && event.key === '.') {
    event.preventDefault();
    openPalette();
    return;
  }

  if (paletteElements.overlay.hidden) {
    return;
  }

  if (event.key === 'Escape') {
    event.preventDefault();
    closePalette();
    return;
  }

  if (event.key === 'ArrowDown') {
    event.preventDefault();
    activeIndex = Math.min(activeIndex + 1, filteredCommands.length - 1);
    renderPalette();
    return;
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault();
    activeIndex = Math.max(activeIndex - 1, 0);
    renderPalette();
    return;
  }

  if (event.key === 'Enter' && document.activeElement === paletteElements.input) {
    event.preventDefault();
    const activeCommand = filteredCommands[activeIndex];
    if (activeCommand) {
      runCommand(activeCommand);
    }
  }
}

function runCommand(command) {
  window.location.href = command.href;
}

function renderPalette() {
  const search = paletteElements.input.value.trim().toLowerCase();
  filteredCommands = commands.filter((command) => {
    const haystack = `${command.label} ${command.keywords.join(' ')}`.toLowerCase();
    return haystack.includes(search);
  });

  activeIndex = Math.min(activeIndex, Math.max(filteredCommands.length - 1, 0));
  paletteElements.list.innerHTML = '';

  if (!filteredCommands.length) {
    paletteElements.empty.classList.remove(HIDDEN_CLASS);
    return;
  }

  paletteElements.empty.classList.add(HIDDEN_CLASS);
  filteredCommands.forEach((command, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `palette-item${index === activeIndex ? ' active' : ''}`;
    button.textContent = command.label;
    button.addEventListener('click', () => runCommand(command));
    paletteElements.list.appendChild(button);
  });
}

export function openPalette() {
  ensurePalette();
  filteredCommands = [...commands];
  activeIndex = 0;
  paletteElements.overlay.hidden = false;
  paletteElements.input.value = '';
  renderPalette();
  paletteElements.input.focus();
}

export function closePalette() {
  if (!paletteElements) {
    return;
  }
  paletteElements.overlay.hidden = true;
}

// Grid-of-tiles glyph — reads as "command menu".
const PALETTE_ICON =
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>';

// Add the command palette to the sidebar tools row as an icon (after the theme
// button), so it lives with the other chrome and survives the rail collapse.
function mountPaletteToggle() {
  const tools = asideActions();
  if (!tools || tools.querySelector('.palette-toggle')) return;
  const btn = document.createElement('button');
  btn.className = 'palette-toggle';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Open command palette');
  btn.setAttribute('title', `Open command palette (${hotkeyLabel()})`);
  btn.innerHTML = `${PALETTE_ICON}<span class="tool-label">Command palette</span>`;
  btn.addEventListener('click', openPalette);
  tools.appendChild(btn);
}

export function initPage() {
  ensurePalette();
  initTheme();
  mountAsideNav();
  mountReferenceNav(); // not awaited: the static nav above renders without it
  initNavCollapse();
  mountPaletteToggle();
  document.querySelectorAll('.js-open-palette').forEach((button) => {
    button.addEventListener('click', openPalette);
  });
  document.querySelectorAll('[data-hotkey]').forEach((node) => {
    node.textContent = hotkeyLabel();
  });
}

// .aside-nav* rules were inlined (phase D5c). Base link utilities live in
// A_LINK; the active link swaps the hover set for the solid-accent state
// (matching the old .aside-nav a.active override, which won on hover too).
const A_LINK = 'block py-2 px-3 rounded-1 no-underline text-ui leading-[1.3]';
const A_REST = 'text-fg hover:bg-accent-soft hover:text-accent';
const A_ACTIVE = 'bg-accent text-on-accent font-semibold';
const HEADING = 'text-label font-semibold tracking-label uppercase text-muted mb-3';

function navLink(href, label, active) {
  const cls = active ? `${A_LINK} ${A_ACTIVE}` : `${A_LINK} ${A_REST}`;
  return `<li class="m-0"><a class="${cls}" href="${href}"${active ? ' aria-current="page"' : ''}>${label}</a></li>`;
}

// Surface every command-palette destination as a persistent list in the right
// sidebar, so navigation doesn't depend on Cmd+. Grouped by `GROUPS` (the
// catalog-table pages first, dashboard leading), each group under its own
// heading; the current page is marked active and the page's own callouts stay
// below (the .stack gap spaces it).
function mountAsideNav() {
  const aside = document.querySelector('.aside-column');
  if (!aside || aside.querySelector('.aside-nav')) return;

  const here = window.location.pathname;
  const search = window.location.search;
  const linkFor = (c) => {
    const url = new URL(c.href, window.location.origin);
    const active = url.pathname === here && (!url.search || url.search === search);
    return navLink(c.href, c.label, active);
  };

  // One section per group, in GROUPS order. A group with no commands renders
  // nothing, and a command whose group is unknown falls to the last section, so
  // adding a destination can never make it disappear from the nav.
  const lastGroup = GROUPS[GROUPS.length - 1].id;
  const sections = GROUPS.map(({ id, label }) => {
    const inGroup = commands.filter(
      (c) => c.group === id || (id === lastGroup && !GROUPS.some((g) => g.id === c.group)),
    );
    if (!inGroup.length) return '';
    return `<p class="${HEADING} mt-5 first:mt-0">${label}</p><ul class="list-none m-0 p-0">${inGroup.map(linkFor).join('')}</ul>`;
  }).join('');

  const nav = document.createElement('nav');
  nav.className = 'aside-nav';
  nav.innerHTML = sections;
  // Keep the tools row (toggle/theme/palette) on top — insert the nav right
  // after it, not before, so the toggle is always the first thing in the aside
  // and stays reachable in the collapsed rail.
  const tools = aside.querySelector('.aside-tools');
  if (tools) tools.after(nav);
  else aside.prepend(nav);
}

// --- reference cards in the nav -------------------------------------------
// A project's reference card (its links, paths, resume commands) is something
// you jump to from anywhere, so the nav lists every pending card under its
// project. It is fetched after the static nav has rendered and appended to it
// on arrival — the destinations above never wait on this request. No cards (or
// a failed fetch) means no section: an empty heading would only be noise.
const REFERENCE_PATH = '/api/v1/tasks/reference';
const CARD_PAGE = '/card.html';
const UNSCOPED = '(none)';

async function mountReferenceNav() {
  const nav = document.querySelector('.aside-nav');
  if (!nav) return;
  const cards = await fetchReferenceCards();
  // Re-checked after the await: a second initPage() may have mounted it meanwhile.
  if (!cards.length || nav.querySelector('.js-nav-reference')) return;
  nav.appendChild(renderReferenceSection(groupByProject(cards)));
}

// A nav that cannot load its cards still works as a nav, so a failure is
// swallowed into "no cards" rather than surfaced on every page.
async function fetchReferenceCards() {
  try {
    const body = await api.get(REFERENCE_PATH);
    return body?.items ?? [];
  } catch {
    return [];
  }
}

// [[projectName, cards]], sorted by project name; unscoped cards group under
// UNSCOPED and sort with the rest.
function groupByProject(cards) {
  const groups = new Map();
  for (const card of cards) {
    const project = card.projectId || UNSCOPED;
    if (!groups.has(project)) groups.set(project, []);
    groups.get(project).push(card);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function renderReferenceSection(groups) {
  const section = document.createElement('section');
  section.className = 'js-nav-reference mt-5';
  const activeId = currentCardId();
  const body = groups
    .map(([project, cards]) => {
      const links = cards
        .map((c) => navLink(cardHref(c.id), escapeHtml(c.title), c.id === activeId))
        .join('');
      return `<div class="nav-group"><p class="nav-group-title">${escapeHtml(project)}</p><ul class="list-none m-0 p-0">${links}</ul></div>`;
    })
    .join('');
  section.innerHTML = `<p class="${HEADING}">Reference</p>${body}`;
  return section;
}

function cardHref(id) {
  return `${CARD_PAGE}?id=${encodeURIComponent(id)}`;
}

// The card this page shows, if it is a card page — its nav link is marked
// active the way mountAsideNav marks the current destination.
function currentCardId() {
  if (window.location.pathname !== CARD_PAGE) return null;
  return new URLSearchParams(window.location.search).get('id');
}

// Card titles and project names are user text headed for innerHTML.
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text ?? '';
  return div.innerHTML;
}

// --- collapsible sidebar --------------------------------------------------
// The shell's left rail (the "Go to" nav) needed a way to get out of the way
// WITHOUT reflowing the page. A toggle that lives on the sidebar itself flips
// `.nav-collapsed` on <html>; the CSS then shrinks the sidebar to a narrow rail
// (the toggle icon stays visible) rather than removing it — so the grid keeps
// both columns and the centered main content never changes shape. The choice is
// pinned to localStorage so it sticks across pages and reloads; an inline head
// snippet (dashboard.html) applies the class before paint to avoid a flash.
const NAV_KEY = 'navCollapsed';
let navInitialized = false;

// Panel-with-divider glyph — reads as "sidebar".
const NAV_ICON =
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="9" y1="4" x2="9" y2="20"/></svg>';

// The sidebar's top group — holds the nav toggle, prepended so it's the first
// thing in the aside and stays reachable in the collapsed rail.
function asideTools() {
  const aside = document.querySelector('.aside-column');
  if (!aside) return null;
  let tools = aside.querySelector('.aside-tools');
  if (!tools) {
    tools = document.createElement('div');
    tools.className = 'aside-tools';
    aside.prepend(tools);
  }
  return tools;
}

// The sidebar's bottom group — the utility actions (theme + command palette),
// appended last and pinned to the bottom by CSS (mt-auto).
function asideActions() {
  const aside = document.querySelector('.aside-column');
  if (!aside) return null;
  let actions = aside.querySelector('.aside-actions');
  if (!actions) {
    actions = document.createElement('div');
    actions.className = 'aside-actions';
    aside.appendChild(actions);
  }
  return actions;
}

function navCollapsed() {
  return document.documentElement.classList.contains('nav-collapsed');
}

function applyNavCollapsed(collapsed) {
  document.documentElement.classList.toggle('nav-collapsed', collapsed);
  const btn = document.querySelector('.nav-toggle');
  if (btn) {
    btn.setAttribute('aria-expanded', String(!collapsed));
    btn.setAttribute('title', collapsed ? 'Expand navigation' : 'Collapse navigation');
  }
}

function initNavCollapse() {
  if (navInitialized) return;
  navInitialized = true;

  let btn = document.querySelector('.nav-toggle');
  if (!btn) {
    btn = document.createElement('button');
    btn.className = 'nav-toggle';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Toggle navigation');
    btn.innerHTML = `${NAV_ICON}<span class="tool-label">Collapse sidebar</span>`;
    // The toggle belongs to the sidebar tools row so it survives collapse;
    // fall back to the body only if the aside isn't present on this page. It
    // goes first, so it leads the row (theme button follows).
    const host = asideTools() || document.body;
    host.prepend(btn);
  }

  applyNavCollapsed(window.localStorage.getItem(NAV_KEY) === '1');

  btn.addEventListener('click', () => {
    const next = !navCollapsed();
    window.localStorage.setItem(NAV_KEY, next ? '1' : '0');
    applyNavCollapsed(next);
  });
}

// --- canonical dual theme -------------------------------------------------
// "Galileo's Solarized": light by default, Solarized dark on OS preference,
// or an explicit choice pinned to localStorage. Tokens + the .theme-toggle
// style ship in the shared /assets/index.css; this just drives [data-theme]
// on <html> and injects the floating toggle. (Ported from html/assets/index.js
// minus the docs-nav and hljs concerns, which don't apply to this app.)
const THEME_KEY = 'theme';
const THEME = Object.freeze({ light: 'light', dark: 'dark' });
const PREFERS_DARK = '(prefers-color-scheme: dark)';
let themeInitialized = false;

// Sun (currently dark → click for light) and moon (currently light → click for
// dark), matching the shared sidebar icon-button style.
const SUN_ICON =
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON_ICON =
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

function effectiveTheme(stored) {
  if (stored === THEME.light || stored === THEME.dark) return stored;
  return window.matchMedia(PREFERS_DARK).matches ? THEME.dark : THEME.light;
}

function applyTheme(theme) {
  const dark = theme === THEME.dark;
  document.documentElement.setAttribute('data-theme', dark ? THEME.dark : THEME.light);
  const btn = document.querySelector('.theme-toggle');
  if (btn) {
    const label = dark ? 'Light mode' : 'Dark mode';
    btn.innerHTML = `${dark ? SUN_ICON : MOON_ICON}<span class="tool-label">${label}</span>`;
    btn.setAttribute('title', dark ? 'Switch to light' : 'Switch to dark');
  }
}

function initTheme() {
  if (themeInitialized) return;
  themeInitialized = true;

  let btn = document.querySelector('.theme-toggle');
  if (!btn) {
    btn = document.createElement('button');
    // Lives in the sidebar tools row as an icon button (shared style with the
    // nav toggle); the class stays as the JS hook. Falls back to the body only
    // if the aside is absent on this page.
    btn.className = 'theme-toggle';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Toggle theme');
    const host = asideActions() || document.body;
    host.appendChild(btn);
  }

  applyTheme(effectiveTheme(window.localStorage.getItem(THEME_KEY)));

  btn.addEventListener('click', () => {
    const current =
      document.documentElement.getAttribute('data-theme') === THEME.dark ? THEME.dark : THEME.light;
    const next = current === THEME.dark ? THEME.light : THEME.dark;
    window.localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  });

  // Follow the OS only while the user hasn't pinned an explicit choice.
  window.matchMedia(PREFERS_DARK).addEventListener('change', () => {
    if (!window.localStorage.getItem(THEME_KEY)) applyTheme(effectiveTheme(null));
  });
}

