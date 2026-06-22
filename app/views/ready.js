import { api } from '../api.js';
import {
  ROW_ACTIONS,
  clearElement,
  cloneTemplate,
  hideBanner,
  initPage,
  rowActions,
  showBanner,
  taskMetaFragments,
} from '../base.js';
import { editTask } from './task-editor.js';

initPage();

const form = document.querySelector('.js-filters');
const contextFilter = document.querySelector('.js-context-filter');
const list = document.querySelector('.js-ready-list');
const emptyState = document.querySelector('.js-empty');
const banner = document.querySelector('.js-banner');

let contexts = [];
let projects = [];

function fillContextOptions(selectedValue = '') {
  contextFilter.innerHTML = '<option value="">Any context</option>';
  contexts
    .filter((context) => !context.archivedAt)
    .forEach((context) => {
      const option = document.createElement('option');
      option.value = context.label;
      option.textContent = context.label;
      if (context.label === selectedValue) {
        option.selected = true;
      }
      contextFilter.appendChild(option);
    });
}

function renderTasks(tasks) {
  clearElement(list);
  emptyState.hidden = tasks.length !== 0;

  tasks.forEach((task) => {
    const node = cloneTemplate('ready-task-template');
    node.querySelector('.js-title').textContent = task.title;
    node.querySelector('.js-status').textContent = task.status;

    const notes = node.querySelector('.js-notes');
    if (task.notes) {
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

    node.querySelector('.js-complete').addEventListener('click', async () => {
      await api.post(`/api/v1/tasks/${task.id}/complete`, {});
      await loadTasks();
    });
    node.querySelector('.js-drop').addEventListener('click', async () => {
      await api.post(`/api/v1/tasks/${task.id}/drop`, {});
      await loadTasks();
    });
    node.querySelector('.js-edit').addEventListener('click', async () => {
      const changed = await editTask(task, { projects, contexts });
      if (changed) {
        await loadTasks();
      }
    });

    node.appendChild(rowActions(task, ROW_ACTIONS.move, loadTasks));
    list.appendChild(node);
  });
}

async function loadTasks() {
  hideBanner(banner);
  try {
    const params = Object.fromEntries(new FormData(form).entries());
    const tasks = await api.get('/api/v1/tasks/ready', params);
    renderTasks(tasks);
  } catch (error) {
    showBanner(banner, error.message, 'warn');
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  await loadTasks();
});

async function boot() {
  const [loadedContexts, loadedProjects, currentSettings] = await Promise.all([
    api.get('/api/v1/contexts', { include_archived: true }),
    api.get('/api/v1/projects'),
    api.get('/api/v1/settings'),
  ]);
  contexts = loadedContexts;
  projects = loadedProjects;
  fillContextOptions(currentSettings.defaultContext ?? '');
  await loadTasks();
}

void boot();
