import { api, flash } from '../api.js';
import { mountLayout } from '../layout.js';

const listEl = document.getElementById('list');

function ageOf(iso) {
  const ms = Date.now() - new Date(iso).getTime();
  const d = Math.floor(ms / 86400000);
  if (d <= 0) return 'today';
  if (d === 1) return '1 day';
  if (d < 7) return `${d} days`;
  if (d < 30) return `${Math.floor(d/7)}w`;
  return `${Math.floor(d/30)}mo`;
}

async function load() {
  const inbox = await api.inbox();
  listEl.innerHTML = '';
  if (inbox.items.length === 0) {
    listEl.appendChild(document.getElementById('t-empty').content.cloneNode(true));
    return;
  }
  const tpl = document.getElementById('t-task-row');
  for (const t of inbox.items) {
    const node = tpl.content.cloneNode(true);
    const root = node.querySelector('.task-row');
    root.dataset.id = t.id;
    root.querySelector('.t-title').textContent = t.title;
    root.querySelector('.t-age').textContent = `captured ${ageOf(t.created_at)} ago`;
    root.querySelectorAll('button[data-action]').forEach(b => {
      b.addEventListener('click', () => handle(b.dataset.action, t));
    });
    listEl.appendChild(node);
  }
}

async function handle(action, task) {
  if (action === 'clarify') return openClarify(task);
  if (action === 'defer')   return openDefer(task);
  if (action === 'drop') {
    if (!confirm(`Drop "${task.title}"?`)) return;
    try {
      await api.dropTask(task.id);
      flash('Dropped', 'success');
      await load();
      mountLayout({ active: '/inbox.html' });
    } catch (e) { flash(e.message || 'Drop failed', 'error'); }
  }
}

async function openClarify(task) {
  const tpl = document.getElementById('t-clarify-modal');
  const node = tpl.content.cloneNode(true);
  const overlay = node.querySelector('.modal-overlay');
  document.body.appendChild(overlay);

  overlay.querySelector('[data-slot="title-display"]').textContent = task.title;

  // populate projects + contexts
  const [projects, contexts] = await Promise.all([api.projects(), api.contexts(true)]);
  const projectSelect = overlay.querySelector('[data-field="project_id"]');
  for (const p of projects) {
    const opt = document.createElement('option');
    opt.value = p.id; opt.textContent = p.name;
    projectSelect.appendChild(opt);
  }
  const contextSelect = overlay.querySelector('[data-field="context"]');
  for (const c of contexts) {
    const opt = document.createElement('option');
    opt.value = c.label; opt.textContent = c.label;
    contextSelect.appendChild(opt);
  }

  const statusSelect = overlay.querySelector('[data-field="status"]');
  const nextRegion = overlay.querySelector('[data-region="next-fields"]');
  const waitingRegion = overlay.querySelector('[data-region="waiting-fields"]');
  const twoMinRegion = overlay.querySelector('[data-region="two-min"]');
  const timeInput = overlay.querySelector('[data-field="time_estimate_minutes"]');

  function refreshRegions() {
    const s = statusSelect.value;
    nextRegion.classList.toggle('hidden', !(s === 'next'));
    waitingRegion.classList.toggle('hidden', s !== 'waiting');
  }
  statusSelect.addEventListener('change', refreshRegions);
  refreshRegions();

  timeInput.addEventListener('input', () => {
    const v = parseInt(timeInput.value, 10);
    twoMinRegion.classList.toggle('hidden', !(v && v <= 2));
  });

  function close() { overlay.remove(); document.removeEventListener('keydown', escClose); }
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  overlay.querySelectorAll('[data-action="close"]').forEach(b => b.addEventListener('click', close));
  function escClose(e) { if (e.key === 'Escape') close(); }
  document.addEventListener('keydown', escClose);

  overlay.querySelector('[data-action="do-now"]').addEventListener('click', async () => {
    try {
      await api.completeTask(task.id);
      flash('Done.', 'success');
      close();
      await load();
      mountLayout({ active: '/inbox.html' });
    } catch (e) { flash(e.message || 'Failed', 'error'); }
  });

  overlay.querySelector('[data-action="submit"]').addEventListener('click', async () => {
    const status = statusSelect.value;
    const payload = { status };
    if (status === 'waiting') {
      const w = overlay.querySelector('[data-field="waiting_on"]').value.trim();
      if (!w) { flash('waiting_on is required', 'error'); return; }
      payload.waiting_on = w;
    }
    if (status === 'next') {
      const pid = overlay.querySelector('[data-field="project_id"]').value;
      const ctx = overlay.querySelector('[data-field="context"]').value;
      const energy = overlay.querySelector('[data-field="energy"]').value;
      const time = overlay.querySelector('[data-field="time_estimate_minutes"]').value;
      const due = overlay.querySelector('[data-field="due_at"]').value;
      if (pid) payload.project_id = pid;
      if (ctx) payload.context = ctx;
      if (energy) payload.energy = energy;
      if (time) payload.time_estimate_minutes = parseInt(time, 10);
      if (due) payload.due_at = new Date(due).toISOString();
    }
    const notes = overlay.querySelector('[data-field="notes"]').value.trim();
    if (notes) payload.notes = notes;

    try {
      await api.clarifyTask(task.id, payload);
      flash('Clarified', 'success');
      close();
      await load();
      mountLayout({ active: '/inbox.html' });
    } catch (e) { flash(e.message || 'Clarify failed', 'error'); }
  });
}

async function openDefer(task) {
  const tpl = document.getElementById('t-defer-modal');
  const node = tpl.content.cloneNode(true);
  const overlay = node.querySelector('.modal-overlay');
  document.body.appendChild(overlay);

  function close() { overlay.remove(); }
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  overlay.querySelectorAll('[data-action="close"]').forEach(b => b.addEventListener('click', close));

  overlay.querySelector('[data-action="submit"]').addEventListener('click', async () => {
    const v = overlay.querySelector('[data-field="defer_until"]').value;
    if (!v) { flash('Pick a date', 'error'); return; }
    try {
      await api.updateTask(task.id, { defer_until: new Date(v).toISOString() });
      flash('Deferred', 'success');
      close();
      await load();
      mountLayout({ active: '/inbox.html' });
    } catch (e) { flash(e.message || 'Defer failed', 'error'); }
  });
}

await mountLayout({ active: '/inbox.html' });
await load();

// Deep-link: ?clarify=<id> opens the clarify modal directly
const params = new URLSearchParams(location.search);
const clarifyId = params.get('clarify');
if (clarifyId) {
  try {
    const t = await api.task(clarifyId);
    if (t.status === 'inbox') openClarify(t);
  } catch {}
}
