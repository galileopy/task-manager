import { api } from '../api.js';
import { clearElement, cloneTemplate, initPage, taskMetaFragments } from '../base.js';

initPage();

const clearStep = document.querySelector('.js-clear-step');
const currentStep = document.querySelector('.js-current-step');
const stepButtons = document.querySelectorAll('.js-step-button');

function setStep(step) {
  clearStep.classList.toggle('hidden', step !== 'clear');
  currentStep.classList.toggle('hidden', step !== 'current');
  stepButtons.forEach((button) => {
    button.classList.toggle('active', button.dataset.step === step);
  });
  window.localStorage.setItem('weekly-review-step', step);
}

function renderTaskRows(container, tasks) {
  clearElement(container);
  if (!tasks.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Nothing flagged here.';
    container.appendChild(empty);
    return;
  }

  tasks.forEach((task) => {
    const node = cloneTemplate('review-task-template');
    node.querySelector('.js-title').textContent = task.title;
    const meta = node.querySelector('.js-meta');
    taskMetaFragments(task).forEach((fragment) => {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = fragment;
      meta.appendChild(tag);
    });
    container.appendChild(node);
  });
}

function renderProjects(container, projects) {
  clearElement(container);
  if (!projects.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Nothing flagged here.';
    container.appendChild(empty);
    return;
  }

  projects.forEach((project) => {
    const node = cloneTemplate('review-project-template');
    node.querySelector('.js-name').textContent = project.name;
    node.querySelector('.js-state').textContent = project.status;
    node.querySelector('.js-outcome').textContent = project.outcome || 'No outcome yet.';
    node.querySelector('.js-reviewed').addEventListener('click', async () => {
      await api.patch(`/api/v1/projects/${project.id}`, { markReviewedNow: true });
      await load();
    });
    container.appendChild(node);
  });
}

async function load() {
  const weeklyReview = await api.get('/api/v1/reviews/weekly');
  document.querySelector('.js-inbox-count').textContent = String(weeklyReview.report.inboxCount);
  renderTaskRows(document.querySelector('.js-aging-inbox'), weeklyReview.report.agingInbox);
  renderTaskRows(document.querySelector('.js-aging-waiting'), weeklyReview.report.agingWaiting);
  renderTaskRows(document.querySelector('.js-aging-someday'), weeklyReview.report.agingSomeday);
  renderProjects(document.querySelector('.js-stuck-projects'), weeklyReview.report.stuckProjects);
  renderProjects(document.querySelector('.js-overdue-projects'), weeklyReview.report.overdueProjects);
}

stepButtons.forEach((button) => {
  button.addEventListener('click', () => {
    setStep(button.dataset.step);
  });
});

setStep(window.localStorage.getItem('weekly-review-step') || 'clear');
void load();
