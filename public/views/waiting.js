import { api, flash } from '../api.js';
import { mountLayout } from '../layout.js';

const listEl = document.getElementById('list');

function ageOf(iso) {
  const ms = Date.now() - new Date(iso).getTime();
  const d = Math.floor(ms / 86400000);
  if (d <= 0) return 'today';
  if (d === 1) return '1 day';
  return `${d} days`;
}

function escape(s) { return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

async function load() {
  const items = await api.tasks({ status: 'waiting' });
  listEl.innerHTML = '';
  if (items.length === 0) {
    listEl.innerHTML = `<div class="empty-state"><h3>Nothing waiting.</h3></div>`;
    return;
  }
  for (const t of items) {
    const div = document.createElement('div');
    div.className = 'task-row';
    div.innerHTML = `
      <div class="grow">
        <div class="t-title">${escape(t.title)}</div>
        <div class="t-meta">
          <span class="pill warning">${escape(t.waiting_on || '—')}</span>
          <span class="muted">aging ${ageOf(t.created_at)}</span>
        </div>
      </div>
      <div class="t-actions">
        <button class="btn success sm" data-action="done">Done</button>
        <button class="btn ghost sm" data-action="back">Move to inbox</button>
      </div>
    `;
    div.querySelector('[data-action="done"]').addEventListener('click', async () => {
      try { await api.completeTask(t.id); flash('Done.', 'success'); load(); } catch (e) { flash(e.message, 'error'); }
    });
    div.querySelector('[data-action="back"]').addEventListener('click', async () => {
      try { await api.updateTask(t.id, { status: 'inbox' }); flash('Back in inbox', 'success'); load(); } catch (e) { flash(e.message, 'error'); }
    });
    listEl.appendChild(div);
  }
}

await mountLayout({ active: '/waiting.html' });
await load();
