import { api, flash, escape } from '../api.js';
import { mountLayout } from '../layout.js';

const id = new URLSearchParams(location.search).get('id');
if (!id) location.href = '/projects.html';

const nameEl = document.getElementById('name');
const outcomeEl = document.getElementById('outcome');
const statusEl = document.getElementById('status');
const tasksEl = document.getElementById('tasks');

async function load() {
  const p = await api.project(id);
  nameEl.textContent = p.name;
  outcomeEl.value = p.outcome || '';
  statusEl.value = p.status;
  tasksEl.innerHTML = '';
  if (p.tasks.length === 0) {
    tasksEl.innerHTML = `<div class="muted">No tasks under this project yet.</div>`;
    return;
  }
  const tpl = document.getElementById('t-task');
  for (const t of p.tasks) {
    const node = tpl.content.cloneNode(true);
    const root = node.querySelector('.task-row');
    root.querySelector('.t-title').textContent = t.title;
    const meta = root.querySelector('.t-meta');
    const bits = [];
    if (t.context) bits.push(`<span class="pill info">${escape(t.context)}</span>`);
    if (t.energy) bits.push(`<span class="pill">${escape(t.energy)}</span>`);
    if (t.time_estimate_minutes) bits.push(`<span class="muted">${t.time_estimate_minutes}m</span>`);
    meta.innerHTML = bits.join(' ');
    const s = root.querySelector('[data-slot="status"]');
    s.textContent = t.status;
    if (t.status === 'done') s.classList.add('success');
    else if (t.status === 'dropped') s.classList.add('warn');
    else if (t.status === 'waiting') s.classList.add('warning');
    tasksEl.appendChild(node);
  }
}

document.getElementById('save-outcome').addEventListener('click', async () => {
  try {
    await api.updateProject(id, { outcome: outcomeEl.value });
    flash('Saved', 'success');
  } catch (e) { flash(e.message || 'Failed', 'error'); }
});

statusEl.addEventListener('change', async () => {
  try {
    await api.updateProject(id, { status: statusEl.value });
    flash(`Project marked ${statusEl.value}`, 'success');
    load();
  } catch (e) { flash(e.message || 'Failed', 'error'); }
});

await mountLayout({ active: '/projects.html' });
await load();
