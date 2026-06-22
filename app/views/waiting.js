import { api } from '../api.js';
import { ROW_ACTIONS, ageLabel, clearElement, cloneTemplate, initPage, rowActions, taskMetaFragments } from '../base.js';

initPage();

const list = document.querySelector('.js-waiting-list');
const emptyState = document.querySelector('.js-empty');

async function load() {
  const tasks = await api.get('/api/v1/tasks/waiting');
  clearElement(list);
  emptyState.hidden = tasks.length !== 0;

  tasks.forEach((task) => {
    const node = cloneTemplate('waiting-task-template');
    node.querySelector('.js-title').textContent = task.title;
    node.querySelector('.js-age').textContent = ageLabel(task.ageDays);
    node.querySelector('.js-waiting-on').textContent = task.waitingOn
      ? `Waiting on: ${task.waitingOn}`
      : 'Waiting on: not specified';

    const meta = node.querySelector('.js-meta');
    taskMetaFragments(task).forEach((fragment) => {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = fragment;
      meta.appendChild(tag);
    });

    node.appendChild(rowActions(task, ROW_ACTIONS.full, load));
    list.appendChild(node);
  });
}

void load();
