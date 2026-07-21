import { commands, hotkeyLabel } from './commands.js';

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

export function initPage() {
  ensurePalette();
  initTheme();
  mountAsideNav();
  initNavCollapse();
  document.querySelectorAll('.js-open-palette').forEach((button) => {
    button.addEventListener('click', openPalette);
  });
  document.querySelectorAll('[data-hotkey]').forEach((node) => {
    node.textContent = hotkeyLabel();
  });
}

// Surface every command-palette destination as a persistent "Go to" list in
// the right sidebar, so navigation doesn't depend on Cmd+. The current page is
// marked active; the page's own callouts stay below (the .stack gap spaces it).
function mountAsideNav() {
  const aside = document.querySelector('.aside-column');
  if (!aside || aside.querySelector('.aside-nav')) return;

  const here = window.location.pathname;
  const search = window.location.search;
  // .aside-nav* rules were inlined (phase D5c). Base link utilities live in
  // A_LINK; the active link swaps the hover set for the solid-accent state
  // (matching the old .aside-nav a.active override, which won on hover too).
  const A_LINK = 'block py-2 px-3 rounded-1 no-underline text-ui leading-[1.3]';
  const A_REST = 'text-fg hover:bg-accent-soft hover:text-accent';
  const A_ACTIVE = 'bg-accent text-on-accent font-semibold';
  const items = commands
    .map((c) => {
      const url = new URL(c.href, window.location.origin);
      const active = url.pathname === here && (!url.search || url.search === search);
      const cls = active ? `${A_LINK} ${A_ACTIVE}` : `${A_LINK} ${A_REST}`;
      return `<li class="m-0"><a class="${cls}" href="${c.href}"${active ? ' aria-current="page"' : ''}>${c.label}</a></li>`;
    })
    .join('');

  const nav = document.createElement('nav');
  nav.className = 'aside-nav';
  nav.innerHTML = `<p class="text-label font-semibold tracking-label uppercase text-muted mb-3">Go to</p><ul class="list-none m-0 p-0">${items}</ul>`;
  aside.prepend(nav);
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
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="9" y1="4" x2="9" y2="20"/></svg>';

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
    btn.innerHTML = NAV_ICON;
    // The toggle belongs to the sidebar so it survives collapse; fall back to
    // the body only if the aside isn't present on this page.
    const host = document.querySelector('.aside-column') || document.body;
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

function effectiveTheme(stored) {
  if (stored === THEME.light || stored === THEME.dark) return stored;
  return window.matchMedia(PREFERS_DARK).matches ? THEME.dark : THEME.light;
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === THEME.dark ? THEME.dark : THEME.light);
  const btn = document.querySelector('.theme-toggle');
  if (btn) btn.textContent = theme === THEME.dark ? '☀ light' : '☾ dark';
}

function initTheme() {
  if (themeInitialized) return;
  themeInitialized = true;

  let btn = document.querySelector('.theme-toggle');
  if (!btn) {
    btn = document.createElement('button');
    // .theme-toggle rule inlined (phase D5c); the class stays only as the JS hook.
    btn.className =
      'theme-toggle fixed top-6 right-6 bg-bg-2 text-fg border border-solid border-rule rounded-4 py-2 px-4 text-ui cursor-pointer z-10 hover:border-accent hover:text-accent font-mono';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Toggle theme');
    document.body.appendChild(btn);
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

