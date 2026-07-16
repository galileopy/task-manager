import { api } from '../api.js';
import {
  BANNER,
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

const PROJECTS_PATH = '/api/v1/projects';
const CONTEXTS_PATH = '/api/v1/contexts';

const params = new URLSearchParams(window.location.search);
const projectId = params.get('id');
const banner = document.querySelector('.js-banner');
const projectName = document.querySelector('.js-project-name');
const settingsForm = document.querySelector('.js-project-settings-form');
const taskList = document.querySelector('.js-task-list');

let contexts = [];
let projects = [];
let currentProject = null;

async function load() {
  if (!projectId) {
    showBanner(banner, 'Missing project id.', BANNER.WARN);
    return;
  }

  const [project, loadedContexts, loadedProjects] = await Promise.all([
    api.get(`${PROJECTS_PATH}/${projectId}`),
    api.get(CONTEXTS_PATH, { include_archived: true }),
    api.get(PROJECTS_PATH),
  ]);
  currentProject = project;
  contexts = loadedContexts;
  projects = loadedProjects;
  projectName.textContent = project.name;
  fillProjectForm(project);
  renderTasks(project.tasks);
}

function fillProjectForm(project) {
  settingsForm.elements.name.value = project.name;
  settingsForm.elements.outcome.value = project.outcome ?? '';
  settingsForm.elements.status.value = project.status;
  settingsForm.elements.reviewCadenceDays.value = project.reviewCadenceDays;
}

function renderTasks(tasks) {
  clearElement(taskList);

  if (!tasks.length) {
    taskList.appendChild(emptyState('No tasks are linked to this project yet.'));
    return;
  }

  tasks.forEach((task) => taskList.appendChild(renderTaskCard(task)));
}

function emptyState(message) {
  const empty = document.createElement('div');
  empty.className = 'p-6 border border-dashed border-rule rounded-[var(--r-2)] text-fg-2 bg-[color-mix(in_srgb,var(--color-bg-2)_60%,var(--color-bg))]';
  empty.textContent = message;
  return empty;
}

function renderTaskCard(task) {
  const node = cloneTemplate('project-task-template');
  node.querySelector('.js-title').textContent = task.title;
  node.querySelector('.js-status').textContent = task.status;
  fillTaskNotes(node, task);
  fillTaskMeta(node, task);
  wireTaskActions(node, task);
  node.appendChild(rowActions(task, ROW_ACTIONS.move, load));
  return node;
}

function fillTaskNotes(node, task) {
  const notes = node.querySelector('.js-notes');
  if (task.notes) {
    notes.textContent = task.notes;
    notes.classList.remove('hidden');
  }
}

function fillTaskMeta(node, task) {
  const meta = node.querySelector('.js-meta');
  taskMetaFragments(task).forEach((fragment) => {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = fragment;
    meta.appendChild(tag);
  });
}

function wireTaskActions(node, task) {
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
}

settingsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!projectId) {
    return;
  }

  try {
    await api.patch(`${PROJECTS_PATH}/${projectId}`, {
      name: settingsForm.elements.name.value,
      outcome: settingsForm.elements.outcome.value || null,
      status: settingsForm.elements.status.value,
      reviewCadenceDays: Number(settingsForm.elements.reviewCadenceDays.value),
    });
    hideBanner(banner);
    await load();
  } catch (error) {
    showBanner(banner, error.message, BANNER.WARN);
  }
});

void load();
