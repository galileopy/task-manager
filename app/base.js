import { commands, hotkeyLabel } from './commands.js';
import { api } from './api.js';

let paletteMounted = false;
let paletteElements = null;
let filteredCommands = [...commands];
let activeIndex = 0;

function ensurePalette() {
  if (paletteMounted) {
    return;
  }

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
      <div class="palette-empty js-palette-empty hidden">no matches</div>
    </div>
  `;

  document.body.appendChild(overlay);
  paletteElements = {
    overlay,
    input: overlay.querySelector('.js-palette-input'),
    list: overlay.querySelector('.js-palette-list'),
    empty: overlay.querySelector('.js-palette-empty'),
    close: overlay.querySelector('.js-close-palette'),
  };

  paletteElements.input.addEventListener('input', renderPalette);
  paletteElements.close.addEventListener('click', closePalette);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) {
      closePalette();
    }
  });

  window.addEventListener('keydown', (event) => {
    const modifierPressed = navigator.platform.includes('Mac') ? event.metaKey : event.ctrlKey;
    if (modifierPressed && event.key === '.') {
      event.preventDefault();
      openPalette();
      return;
    }

    if (overlay.hidden) {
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
  });

  paletteMounted = true;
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
    paletteElements.empty.classList.remove('hidden');
    return;
  }

  paletteElements.empty.classList.add('hidden');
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
  const items = commands
    .map((c) => {
      const url = new URL(c.href, window.location.origin);
      const active = url.pathname === here && (!url.search || url.search === search);
      return `<li><a href="${c.href}"${active ? ' class="active" aria-current="page"' : ''}>${c.label}</a></li>`;
    })
    .join('');

  const nav = document.createElement('nav');
  nav.className = 'aside-nav';
  nav.innerHTML = `<p class="aside-nav-title">Go to</p><ul>${items}</ul>`;
  aside.prepend(nav);
}

// --- canonical dual theme -------------------------------------------------
// "Galileo's Solarized": light by default, Solarized dark on OS preference,
// or an explicit choice pinned to localStorage. Tokens + the .theme-toggle
// style ship in the shared /assets/index.css; this just drives [data-theme]
// on <html> and injects the floating toggle. (Ported from html/assets/index.js
// minus the docs-nav and hljs concerns, which don't apply to this app.)
const THEME_KEY = 'theme';
let themeInitialized = false;

function effectiveTheme(stored) {
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
  const btn = document.querySelector('.theme-toggle');
  if (btn) btn.textContent = theme === 'dark' ? '☀ light' : '☾ dark';
}

function initTheme() {
  if (themeInitialized) return;
  themeInitialized = true;

  let btn = document.querySelector('.theme-toggle');
  if (!btn) {
    btn = document.createElement('button');
    btn.className = 'theme-toggle';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Toggle theme');
    document.body.appendChild(btn);
  }

  applyTheme(effectiveTheme(window.localStorage.getItem(THEME_KEY)));

  btn.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    window.localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  });

  // Follow the OS only while the user hasn't pinned an explicit choice.
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (!window.localStorage.getItem(THEME_KEY)) applyTheme(effectiveTheme(null));
  });
}

export function cloneTemplate(id) {
  return document.getElementById(id).content.firstElementChild.cloneNode(true);
}

export function clearElement(element) {
  element.replaceChildren();
}

export function formatDateTime(value) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

export function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
  }).format(new Date(value));
}

export function ageLabel(days) {
  if (days <= 0) {
    return 'Today';
  }
  if (days === 1) {
    return '1 day old';
  }
  return `${days} days old`;
}

export function showBanner(element, message, variant = '') {
  element.hidden = false;
  element.className = `banner${variant ? ` ${variant}` : ''}`;
  element.textContent = message;
}

export function hideBanner(element) {
  element.hidden = true;
  element.textContent = '';
  element.className = 'banner';
}

// --- per-row quick actions ------------------------------------------------
// One affordance shared by every task list. A status move is a single PATCH;
// moving *into* waiting needs a blocker, so we prompt for it (mirrors the
// inbox defer prompt). `done`/`drop`/`activate` hit their dedicated routes.
const STATUS_MOVES = new Set(['next', 'waiting', 'someday']);

const ACTION_LABELS = {
  next: '→ Next',
  waiting: '→ Waiting',
  someday: '→ Someday',
  activate: 'Activate now',
  done: 'Done',
  drop: 'Drop',
};

// Preset action sets per list. Read-only lists get the full set; lists that
// already render their own Done/Drop (ready, project) get move-only.
export const ROW_ACTIONS = {
  full: ['next', 'waiting', 'someday', 'done', 'drop'],
  move: ['next', 'waiting', 'someday'],
  tickler: ['activate', 'done', 'drop'],
};

async function runRowAction(key, task) {
  if (key === 'done') return api.post(`/api/v1/tasks/${task.id}/complete`, {}).then(() => true);
  if (key === 'drop') return api.post(`/api/v1/tasks/${task.id}/drop`, {}).then(() => true);
  if (key === 'activate') return api.patch(`/api/v1/tasks/${task.id}`, { deferUntil: null }).then(() => true);
  if (key === 'waiting') {
    const who = window.prompt('Waiting on whom?', task.waitingOn ?? '');
    if (who === null || !who.trim()) return false; // cancelled or blank — abort
    return api.patch(`/api/v1/tasks/${task.id}`, { status: 'waiting', waitingOn: who.trim() }).then(() => true);
  }
  return api.patch(`/api/v1/tasks/${task.id}`, { status: key }).then(() => true);
}

// Build the action-button row for a task. `keys` is one of the ROW_ACTIONS
// presets (or a custom list); the task's current status is skipped so a row
// never offers to move where it already is. `reload` re-fetches the list.
export function rowActions(task, keys, reload) {
  const wrap = document.createElement('div');
  wrap.className = 'row-actions inline-actions';
  keys
    .filter((key) => !(STATUS_MOVES.has(key) && task.status === key))
    .forEach((key) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn ghost${key === 'drop' ? ' danger' : ''}`;
      btn.textContent = ACTION_LABELS[key];
      btn.addEventListener('click', async () => {
        const buttons = wrap.querySelectorAll('button');
        buttons.forEach((b) => (b.disabled = true));
        try {
          const moved = await runRowAction(key, task);
          if (moved) await reload();
          else buttons.forEach((b) => (b.disabled = false));
        } catch (error) {
          window.alert(error.message || 'Action failed');
          buttons.forEach((b) => (b.disabled = false));
        }
      });
      wrap.appendChild(btn);
    });
  return wrap;
}

export function taskMetaFragments(task) {
  return [
    task.context ?? '@anywhere',
    task.energy ?? 'energy open',
    task.timeEstimateMinutes ? `${task.timeEstimateMinutes} min` : 'time open',
    task.waitingOn ? `waiting on ${task.waitingOn}` : null,
    task.deferUntil ? `deferred until ${formatDate(task.deferUntil)}` : null,
  ].filter(Boolean);
}
