import { api, flash } from '../api.js';
import { mountLayout } from '../layout.js';

const listEl = document.getElementById('list');

function escape(s) { return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

async function load() {
  const items = await api.tasks({ status: 'someday' });
  listEl.innerHTML = '';
  if (items.length === 0) {
    listEl.innerHTML = `<div class="empty-state"><h3>Empty.</h3></div>`;
    return;
  }
  for (const t of items) {
    const div = document.createElement('div');
    div.className = 'task-row';
    div.innerHTML = `
      <div class="grow"><div class="t-title">${escape(t.title)}</div>
        <div class="t-meta muted">${new Date(t.created_at).toLocaleDateString()}</div>
      </div>
      <div class="t-actions">
        <button class="btn sm" data-action="promote">Move to inbox</button>
        <button class="btn ghost sm" data-action="drop">Drop</button>
      </div>
    `;
    div.querySelector('[data-action="promote"]').addEventListener('click', async () => {
      try { await api.updateTask(t.id, { status: 'inbox' }); flash('Promoted', 'success'); load(); } catch (e) { flash(e.message, 'error'); }
    });
    div.querySelector('[data-action="drop"]').addEventListener('click', async () => {
      if (!confirm(`Drop "${t.title}"?`)) return;
      try { await api.dropTask(t.id); flash('Dropped', 'success'); load(); } catch (e) { flash(e.message, 'error'); }
    });
    listEl.appendChild(div);
  }
}

await mountLayout({ active: '/someday.html' });
await load();
