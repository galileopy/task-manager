import { api, flash, escape } from '../api.js';
import { mountLayout } from '../layout.js';

const sum = document.getElementById('summary');
const overdueEl = document.getElementById('overdue');
const readyEl = document.getElementById('ready');
const ctxLabel = document.getElementById('default-ctx');

function rowFor(t, onDone) {
  const tpl = document.getElementById('t-row');
  const node = tpl.content.cloneNode(true);
  const root = node.querySelector('.task-row');
  root.dataset.id = t.id;
  root.querySelector('.t-title').textContent = t.title;
  const meta = root.querySelector('.t-meta');
  const bits = [];
  if (t.context) bits.push(`<span class="pill info">${escape(t.context)}</span>`);
  if (t.energy) bits.push(`<span class="pill">${escape(t.energy)} energy</span>`);
  if (t.time_estimate_minutes) bits.push(`<span class="muted">${t.time_estimate_minutes}m</span>`);
  if (t.due_at) bits.push(`<span class="pill warn">due ${new Date(t.due_at).toLocaleDateString()}</span>`);
  meta.innerHTML = bits.join(' ');
  root.querySelector('[data-action="complete"]').addEventListener('click', async () => {
    try {
      await api.completeTask(t.id);
      flash('Done.', 'success');
      onDone();
    } catch (e) { flash(e.message || 'Failed', 'error'); }
  });
  return node;
}

async function load() {
  const today = await api.today();

  sum.innerHTML = `
    <div class="card"><div class="body" style="display:flex; gap:var(--sp-8); flex-wrap: wrap;">
      <div><div class="eyebrow">Inbox</div><div style="font-size:28px;font-weight:600;color:var(--strong);">${today.inbox_count}</div></div>
      <div><div class="eyebrow">Ready</div><div style="font-size:28px;font-weight:600;color:var(--strong);">${today.ready.length}</div></div>
      <div><div class="eyebrow">Overdue</div><div style="font-size:28px;font-weight:600;color:var(--warn);">${today.overdue.length}</div></div>
    </div></div>
  `;

  ctxLabel.textContent = today.default_context ? `context: ${today.default_context}` : 'no default context set';

  overdueEl.innerHTML = '';
  if (today.overdue.length === 0) {
    overdueEl.innerHTML = `<div class="muted">Nothing overdue.</div>`;
  } else {
    for (const t of today.overdue) overdueEl.appendChild(rowFor(t, load));
  }

  readyEl.innerHTML = '';
  if (today.ready.length === 0) {
    readyEl.innerHTML = `<div class="muted">No ready actions. Consider clarifying inbox items.</div>`;
  } else {
    for (const t of today.ready) readyEl.appendChild(rowFor(t, load));
  }
}

await mountLayout({ active: '/today.html' });
await load();
