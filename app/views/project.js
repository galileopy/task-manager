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

const params = new URLSearchParams(window.location.search);
const projectId = params.get('id');
const banner = document.querySelector('.js-banner');
const projectName = document.querySelector('.js-project-name');
const settingsForm = document.querySelector('.js-project-settings-form');
const taskList = document.querySelector('.js-task-list');

let contexts = [];
let projects = [];
let currentProject = null;

function fillProjectForm(project) {
  settingsForm.elements.name.value = project.name;
  settingsForm.elements.outcome.value = project.outcome ?? '';
  settingsForm.elements.status.value = project.status;
  settingsForm.elements.reviewCadenceDays.value = project.reviewCadenceDays;
}

function renderTasks(tasks) {
  clearElement(taskList);

  if (!tasks.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No tasks are linked to this project yet.';
    taskList.appendChild(empty);
    return;
  }

  tasks.forEach((task) => {
    const node = cloneTemplate('project-task-template');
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
      await load();
    });
    node.querySelector('.js-drop').addEventListener('click', async () => {
      await api.post(`/api/v1/tasks/${task.id}/drop`, {});
      await load();
    });
    node.querySelector('.js-edit').addEventListener('click', async () => {
      const changed = await editTask(task, { projects, contexts });
      if (changed) {
        await load();
      }
    });

    node.appendChild(rowActions(task, ROW_ACTIONS.move, load));
    taskList.appendChild(node);
  });
}

async function load() {
  if (!projectId) {
    showBanner(banner, 'Missing project id.', 'warn');
    return;
  }

  const [project, loadedContexts, loadedProjects] = await Promise.all([
    api.get(`/api/v1/projects/${projectId}`),
    api.get('/api/v1/contexts', { include_archived: true }),
    api.get('/api/v1/projects'),
  ]);
  currentProject = project;
  contexts = loadedContexts;
  projects = loadedProjects;
  projectName.textContent = project.name;
  fillProjectForm(project);
  renderTasks(project.tasks);
}

settingsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!projectId) {
    return;
  }

  try {
    await api.patch(`/api/v1/projects/${projectId}`, {
      name: settingsForm.elements.name.value,
      outcome: settingsForm.elements.outcome.value || null,
      status: settingsForm.elements.status.value,
      reviewCadenceDays: Number(settingsForm.elements.reviewCadenceDays.value),
    });
    hideBanner(banner);
    await load();
  } catch (error) {
    showBanner(banner, error.message, 'warn');
  }
});

void load();
