import { api, flash } from '../api.js';
import { mountLayout } from '../layout.js';

const input = document.getElementById('capture-input');
const confirm = document.getElementById('capture-confirm');
const indicator = document.getElementById('inbox-indicator');

async function refreshIndicator() {
  try {
    const inbox = await api.inbox();
    if (inbox.count === 0) {
      indicator.textContent = 'Inbox is empty.';
    } else {
      indicator.innerHTML = `<a href="/inbox.html">${inbox.count} item${inbox.count === 1 ? '' : 's'} awaiting clarification →</a>`;
    }
  } catch (e) {
    indicator.textContent = '';
  }
}

input.addEventListener('keydown', async (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const title = input.value.trim();
  if (!title) {
    input.focus();
    return;
  }
  try {
    await api.createTask({ title });
    input.value = '';
    confirm.classList.add('show');
    clearTimeout(confirm._t);
    confirm._t = setTimeout(() => confirm.classList.remove('show'), 1800);
    refreshIndicator();
    mountLayout({ active: '/' });
  } catch (err) {
    flash(err.message || 'Capture failed', 'error');
  }
});

await mountLayout({ active: '/' });
refreshIndicator();
input.focus();
