import { api } from '../api.js';
import { clearElement, cloneTemplate, hideBanner, initPage, showBanner } from '../base.js';

initPage();

const form = document.querySelector('.js-project-form');
const list = document.querySelector('.js-project-list');
const banner = document.querySelector('.js-banner');

function renderProjects(projects) {
  clearElement(list);

  if (!projects.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No projects yet.';
    list.appendChild(empty);
    return;
  }

  projects.forEach((project) => {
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
    list.appendChild(node);
  });
}

async function load() {
  const projects = await api.get('/api/v1/projects');
  renderProjects(projects);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const formData = new FormData(form);
  try {
    await api.post('/api/v1/projects', {
      name: formData.get('name'),
      outcome: formData.get('outcome') || undefined,
    });
    form.reset();
    hideBanner(banner);
    await load();
  } catch (error) {
    showBanner(banner, error.message, 'warn');
  }
});

void load();
