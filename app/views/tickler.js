import { api } from '../api.js';
import { ROW_ACTIONS, clearElement, cloneTemplate, formatDate, initPage, rowActions, taskMetaFragments } from '../base.js';

initPage();

const list = document.querySelector('.js-tickler-list');
const emptyState = document.querySelector('.js-empty');

async function load() {
  const tasks = await api.get('/api/v1/tasks/tickler');
  clearElement(list);
  emptyState.hidden = tasks.length !== 0;

  tasks.forEach((task) => {
    const node = cloneTemplate('tickler-task-template');
    node.querySelector('.js-title').textContent = task.title;
    node.querySelector('.js-defer-date').textContent = task.deferUntil
      ? `Returns ${formatDate(task.deferUntil)}`
      : 'No return date';

    const meta = node.querySelector('.js-meta');
    taskMetaFragments(task).forEach((fragment) => {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = fragment;
      meta.appendChild(tag);
    });

    node.appendChild(rowActions(task, ROW_ACTIONS.tickler, load));
    list.appendChild(node);
  });
}

void load();
