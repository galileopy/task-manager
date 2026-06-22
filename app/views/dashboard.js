import { initPage } from '../base.js';

// The homepage, ported off server handlebars. It fetches the same view model
// the server used to render (GET /api/v1/dashboard — still computed by
// buildViewModel, so grouping/sort/labels/pills are unchanged) and rebuilds the
// DOM client-side. Markup mirrors the old views/partials/{task-card,project-group}
// and the styling is reused verbatim from /assets/current-tasks.css.

initPage();

const SEL_TAB_BTN = '.tab-btn';
const SEL_TAB_PANEL = '.tab-panel';
const SEL_ANNOT_FORM = '.annot-form';
const SEL_ANNOT_INPUT = '.annot-input';
const ACTIVE_CLASS = 'active';

const DASHBOARD_PATH = '/api/v1/dashboard';
const tasksPath = (uuid) => '/tasks/' + uuid;

const root = document.querySelector('.js-dashboard');

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// task-card.hbs. metaBits + annotations are server-built HTML (escaped within),
// so they go in raw — matching the old {{{...}}} triple-stache.
function taskCardRow(t) {
  const pills = t.pills.length
    ? `<span class="tags">${t.pills
        .map((p) => `<span class="pill${p.cls ? ` ${esc(p.cls)}` : ''}">${esc(p.text)}</span>`)
        .join('')}</span>`
    : '';
  const annot = t.annotations.length ? `<div class="annot">${t.annotations.join(' · ')}</div>` : '';
  const meta = t.metaBits.length ? t.metaBits.join(' · ') : '';
  const startStop = t.isActive
    ? `<button class="act-btn" data-action="stop" data-uuid="${t.uuid}">stop</button>`
    : `<button class="act-btn" data-action="start" data-uuid="${t.uuid}">start</button>`;
  return `<tr class="${esc(t.cardClass)}" data-uuid="${t.uuid}">
    <td class="c-desc">
      <div class="desc-line"><span class="desc">${esc(t.desc)}</span>${pills}</div>
      ${annot}
    </td>
    <td class="c-meta">${meta}</td>
    <td class="c-id"><span class="uuid">${esc(t.shortUuid)}</span><button class="copy-btn" data-uuid="${t.uuid}">copy</button></td>
    <td class="c-start">${startStop}</td>
    <td class="c-done"><button class="act-btn done" data-action="done" data-uuid="${t.uuid}">done</button></td>
    <td class="c-note">
      <button class="act-btn annot-toggle" type="button" data-uuid="${t.uuid}">note</button>
      <form class="annot-form" data-uuid="${t.uuid}" hidden>
        <input class="input annot-input" name="note" placeholder="add a note…" autocomplete="off" />
      </form>
    </td>
  </tr>`;
}

// project-group.hbs
function projectGroup(g) {
  return `<details class="project-group">
    <summary class="proj-label">${esc(g.name)} <span class="pcount">(${g.count})</span></summary>
    <table class="task-table"><tbody>${g.tasks.map(taskCardRow).join('')}</tbody></table>
  </details>`;
}

function render(model) {
  document.querySelector('.js-date').textContent = model.dateStr;

  let html = '';
  if (model.inProgress.count) {
    html += inProgressSection(model.inProgress);
  }
  if (model.next.count) {
    html += nextSection(model.next);
  }
  html += tabsSection(model.tabs);

  root.innerHTML = html;
}

function inProgressSection(inProgress) {
  return `<section>
      <h2>In progress <span class="count">${inProgress.count}</span></h2>
      <table class="task-table"><tbody>${inProgress.tasks.map(taskCardRow).join('')}</tbody></table>
    </section>`;
}

function nextSection(next) {
  return `<section>
      <h2>Next <span class="count">${next.count}</span></h2>
      ${next.groups.map(projectGroup).join('')}
    </section>`;
}

function tabsSection(tabs) {
  const tabBtns = tabs.map(tabButton).join('');
  const panels = tabs.map(tabPanel).join('');
  return `<section><div class="tabs">${tabBtns}</div>${panels}</section>`;
}

function tabButton(t) {
  return `<button class="tab-btn${t.isActive ? ` ${ACTIVE_CLASS}` : ''}" data-tab="${t.id}">${esc(t.label)} <span class="count">${t.count}</span></button>`;
}

function tabPanel(t) {
  const body = t.isEmpty
    ? `<div class="tab-empty">${esc(t.label)} is empty.</div>`
    : t.groups.map(projectGroup).join('');
  return `<div class="tab-panel${t.isActive ? ` ${ACTIVE_CLASS}` : ''}" data-panel="${t.id}">${body}</div>`;
}

function applyTab(id) {
  if (!id) return;
  document
    .querySelectorAll(SEL_TAB_BTN)
    .forEach((b) => b.classList.toggle(ACTIVE_CLASS, b.dataset.tab === id));
  document
    .querySelectorAll(SEL_TAB_PANEL)
    .forEach((p) => p.classList.toggle(ACTIVE_CLASS, p.dataset.panel === id));
}

async function postJSON(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).error || msg; } catch (_) {}
    throw new Error(msg);
  }
  return res.json();
}

// Re-fetch the model and re-render, keeping the open tab — the server stays the
// source of truth for grouping, counts and sort (as it was with /fragment).
async function load() {
  const keep = document.querySelector(`${SEL_TAB_BTN}.${ACTIVE_CLASS}`)?.dataset.tab;
  const model = await (await fetch(DASHBOARD_PATH)).json();
  render(model);
  applyTab(keep);
}

async function runWrite(trigger, fn) {
  if (trigger) trigger.disabled = true;
  try {
    await fn();
    await load();
  } catch (err) {
    alert('Failed: ' + err.message);
    if (trigger) trigger.disabled = false;
  }
}

// Delegated handlers — attached once, survive re-renders.
document.addEventListener('click', (e) => {
  const tab = e.target.closest('.tab-btn');
  if (tab) { applyTab(tab.dataset.tab); return; }

  const copy = e.target.closest('.copy-btn');
  if (copy) {
    navigator.clipboard.writeText(copy.dataset.uuid).then(() => {
      const original = copy.textContent;
      copy.textContent = 'copied';
      copy.classList.add('copied');
      setTimeout(() => { copy.textContent = original; copy.classList.remove('copied'); }, 1200);
    });
    return;
  }

  const note = e.target.closest('.annot-toggle');
  if (note) {
    const form = note.parentElement.querySelector(SEL_ANNOT_FORM);
    if (form) {
      form.hidden = !form.hidden;
      if (!form.hidden) form.querySelector(SEL_ANNOT_INPUT).focus();
    }
    return;
  }

  const act = e.target.closest('.act-btn[data-action]');
  if (act) {
    runWrite(act, () => postJSON(tasksPath(act.dataset.uuid) + '/' + act.dataset.action));
  }
});

document.addEventListener('submit', (e) => {
  const capture = e.target.closest('#capture');
  if (capture) {
    e.preventDefault();
    const d = new FormData(capture);
    const description = (d.get('description') || '').trim();
    if (!description) return;
    const tags = (d.get('tags') || '').split(/\s+/).filter(Boolean);
    runWrite(capture.querySelector('button[type="submit"]'), () =>
      postJSON('/tasks', {
        description,
        project: (d.get('project') || '').trim() || undefined,
        priority: d.get('priority') || undefined,
        due: (d.get('due') || '').trim() || undefined,
        tags,
      }).then(() => capture.reset()),
    );
    return;
  }

  const annot = e.target.closest(SEL_ANNOT_FORM);
  if (annot) {
    e.preventDefault();
    const input = annot.querySelector(SEL_ANNOT_INPUT);
    const noteText = input.value.trim();
    if (!noteText) return;
    runWrite(input, () => postJSON(tasksPath(annot.dataset.uuid) + '/annotate', { note: noteText }));
  }
});

void load();
