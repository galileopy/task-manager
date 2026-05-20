import { api, flash } from '../api.js';
import { mountLayout } from '../layout.js';

const STORAGE_KEY = 'tm.review.step';

function escape(s) { return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function ageOf(iso) {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? 'today' : `${d}d`;
}

function showStep(n) {
  document.getElementById('step-1').classList.toggle('hidden', n !== 1);
  document.getElementById('step-2').classList.toggle('hidden', n !== 2);
  document.querySelectorAll('[data-step]').forEach(b => {
    const isActive = Number(b.dataset.step) === n;
    b.classList.toggle('ghost', !isActive);
  });
  localStorage.setItem(STORAGE_KEY, String(n));
}

document.querySelectorAll('[data-step]').forEach(b => {
  b.addEventListener('click', () => showStep(Number(b.dataset.step)));
});
document.getElementById('reset-step').addEventListener('click', () => {
  localStorage.removeItem(STORAGE_KEY);
  showStep(1);
});

async function loadInbox() {
  const inbox = await api.inbox();
  const el = document.getElementById('inbox-block');
  if (inbox.count === 0) {
    el.innerHTML = `<div class="callout success">Inbox is clear. Continue to step 2.</div>`;
  } else {
    el.innerHTML = `
      <p>You have <strong>${inbox.count}</strong> unclarified item${inbox.count === 1 ? '' : 's'}.</p>
      <a class="btn" href="/inbox.html">Open inbox →</a>
    `;
  }
}

async function loadCurrent() {
  const report = await api.weekly();

  const stuckEl = document.getElementById('stuck');
  document.getElementById('stuck-count').textContent = `${report.stuck_projects.length}`;
  if (report.stuck_projects.length === 0) {
    stuckEl.innerHTML = `<div class="muted">No stuck projects.</div>`;
  } else {
    stuckEl.innerHTML = report.stuck_projects.map(p => `
      <div class="task-row">
        <div class="grow">
          <div class="t-title">${escape(p.name)}</div>
          <div class="t-meta muted">${escape(p.outcome || '(no outcome)')}</div>
        </div>
        <div class="t-actions"><a class="btn ghost sm" href="/project.html?id=${encodeURIComponent(p.id)}">Open</a></div>
      </div>
    `).join('');
  }

  const overdueEl = document.getElementById('overdue-projects');
  document.getElementById('overdue-count').textContent = `${report.projects_overdue.length}`;
  if (report.projects_overdue.length === 0) {
    overdueEl.innerHTML = `<div class="muted">All projects within cadence.</div>`;
  } else {
    overdueEl.innerHTML = report.projects_overdue.map(p => `
      <div class="task-row">
        <div class="grow">
          <div class="t-title">${escape(p.name)}</div>
          <div class="t-meta muted">last reviewed ${p.last_reviewed_at ? ageOf(p.last_reviewed_at) + ' ago' : 'never'}, cadence ${p.review_cadence_days}d</div>
        </div>
        <div class="t-actions">
          <button class="btn success sm" data-mark="${p.id}">Mark reviewed</button>
          <a class="btn ghost sm" href="/project.html?id=${encodeURIComponent(p.id)}">Open</a>
        </div>
      </div>
    `).join('');
    overdueEl.querySelectorAll('[data-mark]').forEach(b => {
      b.addEventListener('click', async () => {
        try {
          await api.updateProject(b.dataset.mark, { last_reviewed_at: new Date().toISOString() });
          flash('Marked reviewed', 'success');
          loadCurrent();
        } catch (e) { flash(e.message, 'error'); }
      });
    });
  }

  const sections = [
    ['aging-inbox',   report.aging_inbox,   report.thresholds.inbox_days],
    ['aging-waiting', report.aging_waiting, report.thresholds.waiting_days],
    ['aging-someday', report.aging_someday, report.thresholds.someday_days],
  ];
  for (const [id, items, days] of sections) {
    document.getElementById(id + '-thresh').textContent = `older than ${days}d`;
    const el = document.getElementById(id);
    if (items.length === 0) {
      el.innerHTML = `<div class="muted">Nothing past threshold.</div>`;
    } else {
      el.innerHTML = items.map(t => `
        <div class="task-row">
          <div class="grow">
            <div class="t-title">${escape(t.title)}</div>
            <div class="t-meta muted">created ${ageOf(t.created_at)} ago</div>
          </div>
        </div>
      `).join('');
    }
  }
}

await mountLayout({ active: '/review.html' });

const saved = Number(localStorage.getItem(STORAGE_KEY)) || 1;
showStep(saved);
await loadInbox();
await loadCurrent();
