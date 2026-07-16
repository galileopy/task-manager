import { api } from '../api.js';
import { ROW_ACTIONS, clearElement, cloneTemplate, initPage, rowActions, taskMetaFragments } from '../base.js';

initPage();

function renderTaskList(container, tasks) {
  clearElement(container);

  if (!tasks.length) {
    const empty = document.createElement('div');
    empty.className = 'p-6 border border-dashed border-rule rounded-[var(--r-2)] text-fg-2 bg-[color-mix(in_srgb,var(--color-bg-2)_60%,var(--color-bg))]';
    empty.textContent = 'Nothing to show here.';
    container.appendChild(empty);
    return;
  }

  tasks.forEach((task) => {
    const node = cloneTemplate('today-task-template');
    node.querySelector('.js-title').textContent = task.title;

    const meta = node.querySelector('.js-meta');
    taskMetaFragments(task).forEach((fragment) => {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = fragment;
      meta.appendChild(tag);
    });
    if (task.ageDays !== undefined) {
      const age = document.createElement('span');
      age.className = 'pill warning';
      age.textContent = `${task.ageDays}d`;
      meta.appendChild(age);
    }

    node.appendChild(rowActions(task, ROW_ACTIONS.full, load));
    container.appendChild(node);
  });
}

async function load() {
  const today = await api.get('/api/v1/tasks/today');
  document.querySelector('.js-inbox-count').textContent = String(today.inboxCount);
  document.querySelector('.js-ready-count').textContent = String(today.ready.length);
  document.querySelector('.js-overdue-count').textContent = String(today.overdue.length);
  renderTaskList(document.querySelector('.js-ready-list'), today.ready);
  renderTaskList(document.querySelector('.js-overdue-list'), today.overdue);
}

void load();
