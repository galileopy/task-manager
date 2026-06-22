import { api } from '../api.js';
import { clearElement, cloneTemplate, hideBanner, initPage, showBanner } from '../base.js';

initPage();

const settingsForm = document.querySelector('.js-settings-form');
const contextForm = document.querySelector('.js-context-form');
const defaultContextSelect = document.querySelector('.js-default-context');
const contextList = document.querySelector('.js-context-list');
const banner = document.querySelector('.js-banner');

let contexts = [];
let currentSettings = null;

function fillDefaultContext() {
  defaultContextSelect.innerHTML = '<option value="">No default context</option>';
  contexts
    .filter((context) => !context.archivedAt)
    .forEach((context) => {
      const option = document.createElement('option');
      option.value = context.label;
      option.textContent = context.label;
      if (currentSettings?.defaultContext === context.label) {
        option.selected = true;
      }
      defaultContextSelect.appendChild(option);
    });
}

function renderContexts() {
  clearElement(contextList);

  contexts.forEach((context, index) => {
    const node = cloneTemplate('context-template');
    node.querySelector('.js-label').textContent = context.label;
    node.querySelector('.js-rename').value = context.label;
    if (context.archivedAt) {
      node.querySelector('.js-archived').classList.remove('hidden');
    }

    node.querySelector('.js-save').addEventListener('click', async () => {
      await api.patch(`/api/v1/contexts/${context.id}`, {
        label: node.querySelector('.js-rename').value.trim(),
      });
      await load();
    });

    node.querySelector('.js-archive').addEventListener('click', async () => {
      await api.patch(`/api/v1/contexts/${context.id}`, { archived: true });
      await load();
    });

    node.querySelector('.js-move-up').disabled = index === 0;
    node.querySelector('.js-move-up').addEventListener('click', async () => {
      await api.patch(`/api/v1/contexts/${context.id}`, { sortOrder: Math.max(1, context.sortOrder - 1) });
      await load();
    });

    node.querySelector('.js-move-down').disabled = index === contexts.length - 1;
    node.querySelector('.js-move-down').addEventListener('click', async () => {
      await api.patch(`/api/v1/contexts/${context.id}`, { sortOrder: context.sortOrder + 1 });
      await load();
    });

    contextList.appendChild(node);
  });
}

async function load() {
  [contexts, currentSettings] = await Promise.all([
    api.get('/api/v1/contexts', { include_archived: true }),
    api.get('/api/v1/settings'),
  ]);

  fillDefaultContext();
  settingsForm.elements.inboxAgeThresholdDays.value = currentSettings.inboxAgeThresholdDays;
  settingsForm.elements.waitingAgeThresholdDays.value = currentSettings.waitingAgeThresholdDays;
  settingsForm.elements.somedayAgeThresholdDays.value = currentSettings.somedayAgeThresholdDays;
  renderContexts();
}

settingsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    await api.patch('/api/v1/settings', {
      defaultContext: settingsForm.elements.defaultContext.value || null,
      inboxAgeThresholdDays: Number(settingsForm.elements.inboxAgeThresholdDays.value),
      waitingAgeThresholdDays: Number(settingsForm.elements.waitingAgeThresholdDays.value),
      somedayAgeThresholdDays: Number(settingsForm.elements.somedayAgeThresholdDays.value),
    });
    hideBanner(banner);
    await load();
  } catch (error) {
    showBanner(banner, error.message, 'warn');
  }
});

contextForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const label = contextForm.elements.label.value.trim();
  if (!label) {
    showBanner(banner, 'Enter a context label.', 'warn');
    return;
  }

  try {
    await api.post('/api/v1/contexts', { label });
    contextForm.reset();
    hideBanner(banner);
    await load();
  } catch (error) {
    showBanner(banner, error.message, 'warn');
  }
});

void load();
