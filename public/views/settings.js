import { api, flash } from '../api.js';
import { mountLayout } from '../layout.js';

function escape(s) { return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

async function loadContexts() {
  const contexts = await api.contexts();
  const body = document.getElementById('ctx-list');
  body.innerHTML = '';
  for (const c of contexts) {
    const tr = document.createElement('tr');
    const archived = !!c.archived_at;
    tr.innerHTML = `
      <td><span class="pill ${archived ? 'warning' : ''}">${escape(c.label)}</span></td>
      <td>${c.sort_order}</td>
      <td>${archived ? '<span class="muted">archived</span>' : 'active'}</td>
      <td class="right">
        ${archived
          ? `<button class="btn ghost sm" data-action="unarchive">Restore</button>`
          : `<button class="btn ghost sm" data-action="archive">Archive</button>`
        }
      </td>
    `;
    tr.querySelector('[data-action]')?.addEventListener('click', async (e) => {
      const action = e.target.dataset.action;
      try {
        await api.updateContext(c.id, { archived: action === 'archive' });
        flash('Saved', 'success');
        loadContexts();
        loadDefaultContext();
      } catch (err) { flash(err.message, 'error'); }
    });
    body.appendChild(tr);
  }
}

document.getElementById('ctx-add').addEventListener('click', async () => {
  const input = document.getElementById('ctx-new');
  const v = input.value.trim();
  if (!v) { flash('Label required', 'error'); return; }
  try {
    await api.createContext({ label: v });
    input.value = '';
    flash('Added', 'success');
    loadContexts();
    loadDefaultContext();
  } catch (e) { flash(e.message, 'error'); }
});

async function loadThresholds() {
  const s = await api.settings();
  document.getElementById('th-inbox').value = s.aging_inbox_days || 7;
  document.getElementById('th-waiting').value = s.aging_waiting_days || 14;
  document.getElementById('th-someday').value = s.aging_someday_days || 30;
  document.getElementById('default-ctx').value = s.default_context || '';
}

document.getElementById('save-thresholds').addEventListener('click', async () => {
  try {
    await api.updateSettings({
      aging_inbox_days: document.getElementById('th-inbox').value,
      aging_waiting_days: document.getElementById('th-waiting').value,
      aging_someday_days: document.getElementById('th-someday').value,
    });
    flash('Thresholds saved', 'success');
  } catch (e) { flash(e.message, 'error'); }
});

async function loadDefaultContext() {
  const sel = document.getElementById('default-ctx');
  const current = sel.value;
  sel.innerHTML = '<option value="">— none —</option>';
  const contexts = await api.contexts(true);
  for (const c of contexts) {
    const o = document.createElement('option');
    o.value = c.label; o.textContent = c.label;
    sel.appendChild(o);
  }
  const s = await api.settings();
  sel.value = s.default_context || current || '';
}

document.getElementById('save-default').addEventListener('click', async () => {
  try {
    await api.updateSettings({ default_context: document.getElementById('default-ctx').value });
    flash('Default saved', 'success');
  } catch (e) { flash(e.message, 'error'); }
});

await mountLayout({ active: '/settings.html' });
await loadContexts();
await loadThresholds();
await loadDefaultContext();
