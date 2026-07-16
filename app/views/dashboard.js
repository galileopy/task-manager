import { initPage } from '../base.js';

// The homepage. Fetches the view model (GET /api/v1/dashboard — computed by
// buildViewModel) and renders it as: a pinned "In progress" section on top,
// then ONE unified task list. The list is driven by three view controls whose
// state lives in the querystring (so it survives a refresh):
//   ?state=<next|inbox|waiting|someday>   single-select bucket (the filter chips)
//   ?project=<name|__none__>              independent, composable project filter
//   ?sort=<due|project|urgency>           client-side sort (default due)
// state+project compose (e.g. Next + sensorchat). The server no longer groups
// by project; the client filters and sorts the flat per-state lists.

initPage();

const SEL_ANNOT_FORM = '.annot-form';
const SEL_ANNOT_INPUT = '.annot-input';
const SEL_TICK_FORM = '.tick-form';
const SEL_TICK_INPUT = '.tick-input';
const ACTIVE_CLASS = 'active';

const DASHBOARD_PATH = '/api/v1/dashboard';
const tasksPath = (uuid) => '/tasks/' + uuid;

// Frontend contract with buildViewModel's `states`/`counts` keys. Tab order is
// display-only (Inbox first); DEFAULT_STATE is what loads without a ?state=.
const STATES = ['inbox', 'next', 'waiting', 'someday'];
const STATE_LABELS = { next: 'Next', inbox: 'Inbox', waiting: 'Waiting', someday: 'Someday' };
const DEFAULT_STATE = 'next';

const SORTS = ['due', 'project', 'urgency'];
const SORT_LABELS = { due: 'Due', project: 'Project', urgency: 'Urgency' };
const DEFAULT_SORT = 'due';

// Sentinel for the "(no project)" dropdown option — URL-safe and can't collide
// with a real project name. Maps to a task whose project is null.
const NO_PROJECT = '__none__';
const NO_PROJECT_LABEL = '(no project)';

// Tags that already have their own tab (the GTD state tags). The tag filter
// lists every OTHER tag, so it never duplicates a tab.
const TAB_TAGS = new Set(['in', 'next', 'waiting', 'someday']);

const root = document.querySelector('.js-dashboard');

// Module-scoped cache of the last-fetched model. load() reassigns it on every
// fetch (initial + after each write); the control handlers re-render from it
// without refetching, so switching chip/project/sort is instant.
let model = null;

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// --- querystring view state ------------------------------------------------

function oneOf(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function readView() {
  const qs = new URLSearchParams(window.location.search);
  return {
    state: oneOf(qs.get('state'), STATES, DEFAULT_STATE),
    project: qs.get('project') || null, // validated against the model at render
    tag: qs.get('tag') || null, // validated against the model at render
    sort: oneOf(qs.get('sort'), SORTS, DEFAULT_SORT),
  };
}

function writeView(patch) {
  const next = { ...readView(), ...patch };
  const params = new URLSearchParams();
  if (next.state !== DEFAULT_STATE) params.set('state', next.state);
  if (next.project) params.set('project', next.project);
  if (next.tag) params.set('tag', next.tag);
  if (next.sort !== DEFAULT_SORT) params.set('sort', next.sort);
  const q = params.toString();
  window.history.replaceState(null, '', window.location.pathname + (q ? '?' + q : ''));
}

// --- task row (unchanged markup) -------------------------------------------
// metaBits + annotations are server-built HTML (escaped within), so raw.
function taskCardRow(t, opts = {}) {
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
  // Someday is barred for started tasks, and redundant on the Someday bucket
  // itself (opts.hideSomeday); keep the cell either way so columns line up.
  const someday =
    t.isActive || opts.hideSomeday
      ? ''
      : `<button class="act-btn" data-action="someday" data-uuid="${t.uuid}">someday</button>`;
  // "next" promotes a task from Inbox/Waiting/Someday into the Next bucket; only
  // shown when the row isn't already in Next (opts.showNext, set per bucket).
  const next = opts.showNext
    ? `<button class="act-btn" data-action="next" data-uuid="${t.uuid}">next</button>`
    : '';
  // "tick" parks the task in the tickler on a picked date. Like someday it's
  // barred for started tasks; the date is required, so the button toggles an
  // inline date form (mirrors the note form) that POSTs on submit.
  const tick = t.isActive
    ? ''
    : `<button class="act-btn tick-toggle" type="button" data-uuid="${t.uuid}">tick</button>
      <form class="tick-form" data-uuid="${t.uuid}" hidden>
        <input class="input tick-input" name="date" type="date" required />
      </form>`;
  return `<tr class="${esc(t.cardClass)}" data-uuid="${t.uuid}">
    <td class="c-desc">
      <div class="desc-line"><span class="desc">${esc(t.desc)}</span>${pills}</div>
      ${annot}
    </td>
    <td class="c-meta">${meta}</td>
    <td class="c-id"><span class="uuid">${esc(t.shortUuid)}</span><button class="copy-btn" data-uuid="${t.uuid}">copy</button></td>
    <td class="c-next">${next}</td>
    <td class="c-start">${startStop}</td>
    <td class="c-someday">${someday}</td>
    <td class="c-tick">${tick}</td>
    <td class="c-done"><button class="act-btn done" data-action="done" data-uuid="${t.uuid}">done</button></td>
    <td class="c-note">
      <button class="act-btn annot-toggle" type="button" data-uuid="${t.uuid}">note</button>
      <form class="annot-form" data-uuid="${t.uuid}" hidden>
        <input class="input annot-input" name="note" placeholder="add a note…" autocomplete="off" />
      </form>
    </td>
  </tr>`;
}

// --- filtering + sorting ----------------------------------------------------

// Distinct projects across all four buckets, sorted; plus whether any task has
// no project (so the dropdown offers the "(no project)" option only when real).
function projectOptions() {
  const names = new Set();
  let hasNone = false;
  for (const state of STATES) {
    for (const t of model.states[state] || []) {
      if (t.project) names.add(t.project);
      else hasNone = true;
    }
  }
  return { names: [...names].sort((a, b) => a.localeCompare(b)), hasNone };
}

// The chosen project value is valid only if it's a real present project or the
// no-project sentinel (when some task actually has no project); otherwise treat
// as "All" so a stale ?project= from a refresh doesn't strand an empty list.
function effectiveProject(view, opts) {
  if (view.project === NO_PROJECT) return opts.hasNone ? NO_PROJECT : null;
  if (view.project && opts.names.includes(view.project)) return view.project;
  return null;
}

// Distinct tags across all buckets, minus the tab-state tags (which already
// have a tab) — so the tag filter never lists a duplicate of a tab.
function tagOptions() {
  const names = new Set();
  for (const state of STATES) {
    for (const t of model.states[state] || []) {
      for (const tag of t.tags || []) if (!TAB_TAGS.has(tag)) names.add(tag);
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

// A stale ?tag= that no longer matches any present tag falls back to "All".
function effectiveTag(view, tags) {
  return view.tag && tags.includes(view.tag) ? view.tag : null;
}

const SORTERS = {
  // due asc, nulls last; urgency desc tiebreak.
  due: (a, b) => {
    if (a.dueISO !== b.dueISO) {
      if (a.dueISO == null) return 1;
      if (b.dueISO == null) return -1;
      return a.dueISO < b.dueISO ? -1 : 1;
    }
    return (b.urgency ?? 0) - (a.urgency ?? 0);
  },
  // project name asc, no-project last; urgency desc tiebreak.
  project: (a, b) => {
    const pa = a.project;
    const pb = b.project;
    if (pa !== pb) {
      if (pa == null) return 1;
      if (pb == null) return -1;
      return pa.localeCompare(pb);
    }
    return (b.urgency ?? 0) - (a.urgency ?? 0);
  },
  urgency: (a, b) => (b.urgency ?? 0) - (a.urgency ?? 0),
};

function selectRows(view, project, tag) {
  let rows = (model.states[view.state] || []).slice();
  if (project === NO_PROJECT) rows = rows.filter((t) => t.project == null);
  else if (project) rows = rows.filter((t) => t.project === project);
  if (tag) rows = rows.filter((t) => (t.tags || []).includes(tag));
  return rows.sort(SORTERS[view.sort]);
}

// --- render -----------------------------------------------------------------

function inProgressSection(inProgress) {
  return `<section>
      <h2>In progress <span class="count">${inProgress.count}</span></h2>
      <table class="task-table"><tbody>${inProgress.tasks.map((t) => taskCardRow(t)).join('')}</tbody></table>
    </section>`;
}

// Chip badge counts are full per-bucket totals (state totals), independent of
// the active project filter.
function filterBar(view) {
  const chips = STATES.map(
    (s) =>
      `<button class="tab-btn${s === view.state ? ` ${ACTIVE_CLASS}` : ''}" data-state="${s}">${STATE_LABELS[s]} <span class="count">${model.counts[s] ?? 0}</span></button>`,
  ).join('');
  return `<div class="flex gap-1">${chips}</div>`;
}

function projectControl(view, opts) {
  const optionEls = [`<option value=""${!view.project ? ' selected' : ''}>All projects</option>`];
  for (const name of opts.names) {
    optionEls.push(`<option value="${esc(name)}"${view.project === name ? ' selected' : ''}>${esc(name)}</option>`);
  }
  if (opts.hasNone) {
    optionEls.push(`<option value="${NO_PROJECT}"${view.project === NO_PROJECT ? ' selected' : ''}>${NO_PROJECT_LABEL}</option>`);
  }
  return `<label class="inline-flex items-center gap-2 text-caption text-em">project <select class="input js-project w-auto text-ui py-2 px-3">${optionEls.join('')}</select></label>`;
}

function tagControl(view, tags) {
  const optionEls = [`<option value=""${!view.tag ? ' selected' : ''}>All tags</option>`];
  for (const name of tags) {
    optionEls.push(`<option value="${esc(name)}"${view.tag === name ? ' selected' : ''}>${esc(name)}</option>`);
  }
  return `<label class="inline-flex items-center gap-2 text-caption text-em">tag <select class="input js-tag w-auto text-ui py-2 px-3">${optionEls.join('')}</select></label>`;
}

function sortControl(view) {
  const optionEls = SORTS.map(
    (s) => `<option value="${s}"${s === view.sort ? ' selected' : ''}>${SORT_LABELS[s]}</option>`,
  ).join('');
  return `<label class="inline-flex items-center gap-2 text-caption text-em">sort <select class="input js-sort w-auto text-ui py-2 px-3">${optionEls}</select></label>`;
}

function listSection(view, opts, tags) {
  const project = effectiveProject(view, opts);
  const tag = effectiveTag(view, tags);
  const rows = selectRows(view, project, tag);
  // Offer "next" on every bucket except Next itself; hide "someday" on Someday.
  const showNext = view.state !== 'next';
  const hideSomeday = view.state === 'someday';
  const filters = [
    project ? `in ${esc(project === NO_PROJECT ? NO_PROJECT_LABEL : project)}` : '',
    tag ? `tagged ${esc(tag)}` : '',
  ].filter(Boolean).join(', ');
  const body = rows.length
    ? `<table class="task-table"><tbody>${rows.map((t) => taskCardRow(t, { showNext, hideSomeday })).join('')}</tbody></table>`
    : `<div class="tab-empty">No ${esc(STATE_LABELS[view.state])} tasks${filters ? ` ${filters}` : ''}.</div>`;
  return `<section>
      <div class="flex flex-wrap items-end justify-between gap-4 mb-5 border-b border-rule">${filterBar(view)}<div class="flex flex-wrap items-center gap-4 pb-2">${projectControl(view, opts)}${tagControl(view, tags)}${sortControl(view)}</div></div>
      ${body}
    </section>`;
}

function render() {
  document.querySelector('.js-date').textContent = model.dateStr;
  const view = readView();
  const opts = projectOptions();
  const tags = tagOptions();

  // Reconcile a stale ?project=/?tag= against what's actually present, so the
  // URL and the dropdowns never disagree with the rendered list.
  const project = effectiveProject(view, opts);
  if ((view.project || null) !== (project || null)) writeView({ project: project || null });
  const tag = effectiveTag(view, tags);
  if ((view.tag || null) !== (tag || null)) writeView({ tag: tag || null });

  let html = '';
  if (model.inProgress.count) html += inProgressSection(model.inProgress);
  html += listSection(view, opts, tags);
  root.innerHTML = html;
}

// --- data + writes ----------------------------------------------------------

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

// Refetch the model and re-render, honoring the current querystring view.
async function load() {
  model = await (await fetch(DASHBOARD_PATH)).json();
  render();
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

// --- delegated handlers (attached once, survive re-renders) -----------------

document.addEventListener('click', (e) => {
  const chip = e.target.closest('.tab-btn[data-state]');
  if (chip) {
    writeView({ state: chip.dataset.state });
    render();
    return;
  }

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

  const tick = e.target.closest('.tick-toggle');
  if (tick) {
    const form = tick.parentElement.querySelector(SEL_TICK_FORM);
    if (form) {
      form.hidden = !form.hidden;
      if (!form.hidden) form.querySelector(SEL_TICK_INPUT).focus();
    }
    return;
  }

  const act = e.target.closest('.act-btn[data-action]');
  if (act) {
    runWrite(act, () => postJSON(tasksPath(act.dataset.uuid) + '/' + act.dataset.action));
  }
});

document.addEventListener('change', (e) => {
  const proj = e.target.closest('.js-project');
  if (proj) {
    writeView({ project: proj.value || null });
    render();
    return;
  }
  const tag = e.target.closest('.js-tag');
  if (tag) {
    writeView({ tag: tag.value || null });
    render();
    return;
  }
  const sort = e.target.closest('.js-sort');
  if (sort) {
    writeView({ sort: sort.value });
    render();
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
    return;
  }

  const tick = e.target.closest(SEL_TICK_FORM);
  if (tick) {
    e.preventDefault();
    const input = tick.querySelector(SEL_TICK_INPUT);
    const date = input.value;
    if (!date) return;
    runWrite(input, () => postJSON(tasksPath(tick.dataset.uuid) + '/tick', { date }));
  }
});

void load();
