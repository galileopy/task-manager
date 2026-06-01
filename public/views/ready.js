import { api, flash, escape } from '../api.js';
import { mountLayout } from '../layout.js';

const listEl = document.getElementById('list');
const ctxSel = document.getElementById('f-context');
const energySel = document.getElementById('f-energy');
const minutesInp = document.getElementById('f-minutes');

async function populateContexts() {
  const contexts = await api.contexts(true);
  for (const c of contexts) {
    const o = document.createElement('option');
    o.value = c.label; o.textContent = c.label;
    ctxSel.appendChild(o);
  }
}

function rowFor(t, onDone) {
  const tpl = document.getElementById('t-row');
  const node = tpl.content.cloneNode(true);
  const root = node.querySelector('.task-row');
  root.dataset.id = t.id;
  root.querySelector('.t-title').textContent = t.title;
  const meta = root.querySelector('.t-meta');
  const bits = [];
  if (t.context) bits.push(`<span class="pill info">${escape(t.context)}</span>`);
  if (t.energy) bits.push(`<span class="pill">${escape(t.energy)}</span>`);
  if (t.time_estimate_minutes) bits.push(`<span class="muted">${t.time_estimate_minutes}m</span>`);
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
  const filters = {
    context: ctxSel.value || undefined,
    max_energy: energySel.value || undefined,
    max_minutes: minutesInp.value || undefined,
  };
  const items = await api.ready(filters);
  listEl.innerHTML = '';
  if (items.length === 0) {
    listEl.innerHTML = `<div class="empty-state"><h3>Nothing matches.</h3><p>Loosen filters or clarify more inbox items.</p></div>`;
    return;
  }
  for (const t of items) listEl.appendChild(rowFor(t, load));
}

document.getElementById('apply').addEventListener('click', load);
[ctxSel, energySel].forEach(el => el.addEventListener('change', load));

await mountLayout({ active: '/ready.html' });
await populateContexts();
await load();
