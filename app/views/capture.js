import { api } from '../api.js';
import { hideBanner, initPage, showBanner } from '../base.js';

initPage();

const form = document.querySelector('.js-capture-form');
const input = document.querySelector('.js-capture-input');
const banner = document.querySelector('.js-banner');
const countNodes = document.querySelectorAll('.js-inbox-count');

async function refreshInboxCount() {
  const inbox = await api.get('/api/v1/tasks/inbox');
  countNodes.forEach((node) => {
    node.textContent = String(inbox.count);
  });
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const title = input.value.trim();

  if (!title) {
    showBanner(banner, 'Enter a task title before capturing.', 'warn');
    input.focus();
    return;
  }

  try {
    await api.post('/api/v1/tasks', { title });
    input.value = '';
    input.focus();
    showBanner(banner, 'captured', 'success');
    await refreshInboxCount();
    window.setTimeout(() => hideBanner(banner), 2200);
  } catch (error) {
    showBanner(banner, error.message, 'warn');
  }
});

void refreshInboxCount();
input.focus();
