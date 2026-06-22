import { api } from '../api.js';
import { ROW_ACTIONS, ageLabel, clearElement, cloneTemplate, initPage, rowActions, taskMetaFragments } from '../base.js';

initPage();

const list = document.querySelector('.js-someday-list');
const emptyState = document.querySelector('.js-empty');

async function load() {
  const tasks = await api.get('/api/v1/tasks/someday');
  clearElement(list);
  emptyState.hidden = tasks.length !== 0;

  tasks.forEach((task) => {
    const node = cloneTemplate('someday-task-template');
    node.querySelector('.js-title').textContent = task.title;
    node.querySelector('.js-age').textContent = ageLabel(task.ageDays);

    if (task.notes) {
      const notes = node.querySelector('.js-notes');
      notes.textContent = task.notes;
      notes.classList.remove('hidden');
    }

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
