import { api } from '../api.js';
import { clearElement, cloneTemplate, hideBanner, initPage, showBanner } from '../base.js';

initPage();

const BANNER_WARN = 'warn';
const PROJECTS_PATH = '/api/v1/projects';

const form = document.querySelector('.js-project-form');
const list = document.querySelector('.js-project-list');
const banner = document.querySelector('.js-banner');

async function load() {
  const projects = await api.get(PROJECTS_PATH);
  renderProjects(projects);
}

function renderProjects(projects) {
  clearElement(list);

  if (!projects.length) {
    list.appendChild(emptyState('No projects yet.'));
    return;
  }

  projects.forEach((project) => list.appendChild(renderProjectCard(project)));
}

function emptyState(message) {
  const empty = document.createElement('div');
  empty.className = 'empty-state';
  empty.textContent = message;
  return empty;
}

function renderProjectCard(project) {
  const node = cloneTemplate('project-card-template');
  node.querySelector('.js-name').textContent = project.name;
  node.querySelector('.js-status').textContent = project.status;
  node.querySelector('.js-outcome').textContent = project.outcome || 'No outcome yet.';

  if (project.stuck) {
    node.querySelector('.js-stuck').classList.remove('hidden');
  }

  if (project.nextAction) {
    const nextActionBanner = node.querySelector('.js-next-action-banner');
    nextActionBanner.hidden = false;
    nextActionBanner.textContent = `Next action: ${project.nextAction.title}`;
  }

  node.querySelector('.js-detail-link').href = `/project.html?id=${project.id}`;
  return node;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const formData = new FormData(form);
  try {
    await api.post(PROJECTS_PATH, {
      name: formData.get('name'),
      outcome: formData.get('outcome') || undefined,
    });
    form.reset();
    hideBanner(banner);
    await load();
  } catch (error) {
    showBanner(banner, error.message, BANNER_WARN);
  }
});

void load();
