import { api, flash } from '../api.js';
import { mountLayout } from '../layout.js';

const listEl = document.getElementById('list');

function escape(s) { return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

async function load() {
  const projects = await api.projects();
  listEl.innerHTML = '';
  if (projects.length === 0) {
    listEl.innerHTML = `<div class="empty-state"><h3>No projects yet.</h3><p>Group related tasks under an outcome.</p></div>`;
    return;
  }
  const tpl = document.getElementById('t-project');
  for (const p of projects) {
    const node = tpl.content.cloneNode(true);
    const root = node.querySelector('.card');
    root.querySelector('.title').textContent = p.name;
    const meta = root.querySelector('.meta');
    const tags = [`<span class="pill ${p.status === 'active' ? '' : 'warning'}">${p.status}</span>`];
    if (p.stuck) tags.push(`<span class="pill warn">stuck</span>`);
    meta.innerHTML = tags.join(' ');

    root.querySelector('.outcome').textContent = p.outcome || 'No outcome set.';
    const next = root.querySelector('.next');
    if (p.next_action) {
      next.innerHTML = `<span class="eyebrow">Next action</span><div class="strong" style="margin-top:4px;">${escape(p.next_action.title)}</div>`;
    } else if (p.status === 'active') {
      next.innerHTML = `<span class="pill warn">No next action — stuck</span>`;
    }

    const open = root.querySelector('[data-action="open"]');
    open.href = `/project.html?id=${encodeURIComponent(p.id)}`;
    listEl.appendChild(node);
  }
}

document.getElementById('new').addEventListener('click', () => {
  const tpl = document.getElementById('t-new-modal');
  const node = tpl.content.cloneNode(true);
  const overlay = node.querySelector('.modal-overlay');
  document.body.appendChild(overlay);
  function close() { overlay.remove(); }
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  overlay.querySelectorAll('[data-action="close"]').forEach(b => b.addEventListener('click', close));
  overlay.querySelector('[data-action="submit"]').addEventListener('click', async () => {
    const name = overlay.querySelector('[data-field="name"]').value.trim();
    const outcome = overlay.querySelector('[data-field="outcome"]').value.trim();
    if (!name) { flash('Name required', 'error'); return; }
    try {
      await api.createProject({ name, outcome: outcome || undefined });
      flash('Project created', 'success');
      close();
      await load();
    } catch (e) { flash(e.message || 'Failed', 'error'); }
  });
});

await mountLayout({ active: '/projects.html' });
await load();
