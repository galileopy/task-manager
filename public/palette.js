import { commands } from './commands.js';
import { api } from './api.js';

let overlay;
let listEl;
let inputEl;
let active = 0;
let filtered = [];

function ensureMounted() {
  if (overlay) return;
  overlay = document.createElement('div');
  overlay.className = 'palette-overlay hidden';
  overlay.innerHTML = `
    <div class="palette" role="dialog" aria-label="Command palette">
      <input class="input" type="text" placeholder="Type a command…" autocomplete="off" />
      <ul></ul>
    </div>
  `;
  document.body.appendChild(overlay);
  inputEl = overlay.querySelector('input');
  listEl = overlay.querySelector('ul');

  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  inputEl.addEventListener('input', () => render(inputEl.value));
  inputEl.addEventListener('keydown', onKey);
}

function render(query) {
  const q = query.trim().toLowerCase();
  filtered = q
    ? commands.filter(c => `${c.label} ${c.keywords || ''}`.toLowerCase().includes(q))
    : commands.slice();

  if (filtered.length === 0) {
    listEl.innerHTML = `<li class="empty">no matches</li>`;
    return;
  }
  active = Math.min(active, filtered.length - 1);
  listEl.innerHTML = filtered.map((c, i) => `
    <li class="${i === active ? 'active' : ''}" data-idx="${i}">
      <span>${escape(c.label)}</span>
      <small>${escape(c.href || c.action || '')}</small>
    </li>
  `).join('');
  listEl.querySelectorAll('li[data-idx]').forEach(li => {
    li.addEventListener('mouseenter', () => { active = Number(li.dataset.idx); paint(); });
    li.addEventListener('click', () => run(filtered[Number(li.dataset.idx)]));
  });
}

function paint() {
  listEl.querySelectorAll('li[data-idx]').forEach(li => {
    li.classList.toggle('active', Number(li.dataset.idx) === active);
  });
}

function escape(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function onKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); close(); return; }
  if (e.key === 'ArrowDown') { e.preventDefault(); if (filtered.length) { active = (active + 1) % filtered.length; paint(); } return; }
  if (e.key === 'ArrowUp') { e.preventDefault(); if (filtered.length) { active = (active - 1 + filtered.length) % filtered.length; paint(); } return; }
  if (e.key === 'Enter') {
    e.preventDefault();
    const cmd = filtered[active];
    if (cmd) run(cmd);
  }
}

async function run(cmd) {
  if (cmd.action === 'clarify-first') {
    try {
      const inbox = await api.inbox();
      if (inbox.items.length === 0) {
        close();
        const evt = new CustomEvent('palette-flash', { detail: { message: 'Inbox is empty', kind: '' } });
        window.dispatchEvent(evt);
        return;
      }
      const first = inbox.items[0];
      close();
      window.location.href = `/inbox.html?clarify=${encodeURIComponent(first.id)}`;
    } catch (e) {
      close();
    }
    return;
  }
  if (cmd.href) {
    close();
    window.location.href = cmd.href;
  }
}

export function openPalette() {
  ensureMounted();
  overlay.classList.remove('hidden');
  inputEl.value = '';
  active = 0;
  render('');
  setTimeout(() => inputEl.focus(), 0);
}

function close() {
  if (!overlay) return;
  overlay.classList.add('hidden');
}

export function attachPaletteHotkey() {
  window.addEventListener('keydown', (e) => {
    const isMac = navigator.platform.toLowerCase().includes('mac');
    const mod = isMac ? e.metaKey : e.ctrlKey;
    if (mod && e.key === '.') {
      e.preventDefault();
      openPalette();
    }
  });
}
