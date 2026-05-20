import { api, flash } from '../api.js';
import { mountLayout } from '../layout.js';

const listEl = document.getElementById('list');

function escape(s) { return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

async function load() {
  // All tasks with defer_until in the future, regardless of status
  const all = await api.tasks({});
  const now = new Date().toISOString();
  const items = all.filter(t => t.defer_until && t.defer_until > now && t.status !== 'done' && t.status !== 'dropped');
  items.sort((a, b) => a.defer_until.localeCompare(b.defer_until));

  listEl.innerHTML = '';
  if (items.length === 0) {
    listEl.innerHTML = `<div class="empty-state"><h3>Nothing scheduled.</h3><p>Defer a task from its row to add it here.</p></div>`;
    return;
  }
  for (const t of items) {
    const div = document.createElement('div');
    div.className = 'task-row';
    const date = new Date(t.defer_until);
    div.innerHTML = `
      <div class="grow">
        <div class="t-title">${escape(t.title)}</div>
        <div class="t-meta">
          <span class="pill info">returns ${date.toLocaleDateString()}</span>
          <span class="muted">→ ${escape(t.status)}</span>
        </div>
      </div>
      <div class="t-actions">
        <button class="btn ghost sm" data-action="now">Surface now</button>
      </div>
    `;
    div.querySelector('[data-action="now"]').addEventListener('click', async () => {
      try { await api.updateTask(t.id, { defer_until: '' }); flash('Surfaced', 'success'); load(); } catch (e) { flash(e.message, 'error'); }
    });
    listEl.appendChild(div);
  }
}

await mountLayout({ active: '/tickler.html' });
await load();
