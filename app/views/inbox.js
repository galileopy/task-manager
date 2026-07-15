import { api } from '../api.js';
import {
  BANNER,
  apiTaskPath,
  clearElement,
  cloneTemplate,
  closePalette,
  formatDateTime,
  hideBanner,
  initPage,
  showBanner,
  taskMetaFragments,
} from '../base.js';
import { STATUS } from '/shared/vocab.js';

initPage();

const DO_NOW_MAX_MINUTES = 2;

const list = document.querySelector('.js-inbox-list');
const emptyState = document.querySelector('.js-empty');
const summary = document.querySelector('.js-summary');
const banner = document.querySelector('.js-banner');
const modal = document.querySelector('.js-modal');
const modalTitle = document.querySelector('.js-modal-title');
const modalBanner = document.querySelector('.js-modal-banner');
const form = document.querySelector('.js-clarify-form');
const actionableSelect = document.querySelector('.js-actionable');
const statusSelect = document.querySelector('.js-status');
const projectSelect = document.querySelector('.js-project-select');
const contextSelect = document.querySelector('.js-context-select');
const waitingField = document.querySelector('.js-waiting-field');
const timeEstimateInput = document.querySelector('.js-time-estimate');
const doNowButton = document.querySelector('.js-do-now');
const skipButton = document.querySelector('.js-skip');
const closeButton = document.querySelector('.js-close-modal');
const tickDateInput = document.querySelector('.js-tick-date');
const tickButton = document.querySelector('.js-tick');
const doneButton = document.querySelector('.js-done');

let inboxItems = [];
let projects = [];
let contexts = [];
let activeTask = null;

function toggleModal(open) {
  modal.hidden = !open;
  if (!open) {
    activeTask = null;
    hideBanner(modalBanner);
  }
}

function populateSelect(select, items, labelKey, valueKey, placeholder) {
  select.innerHTML = '';
  const emptyOption = document.createElement('option');
  emptyOption.value = '';
  emptyOption.textContent = placeholder;
  select.appendChild(emptyOption);

  items.forEach((item) => {
    const option = document.createElement('option');
    option.value = item[valueKey];
    option.textContent = item[labelKey];
    select.appendChild(option);
  });
}

function syncClarifyControls() {
  const options = statusOptionsFor(actionableSelect.value);
  repopulateStatusSelect(options);

  waitingField.classList.toggle('hidden', statusSelect.value !== STATUS.WAITING);
  doNowButton.classList.toggle('hidden', !isDoNowEligible());
}

function statusOptionsFor(actionable) {
  return actionable === 'yes'
    ? [
        [STATUS.NEXT, 'Next action'],
        [STATUS.WAITING, 'Waiting on'],
      ]
    : [
        [STATUS.SOMEDAY, 'Someday / Maybe'],
        [STATUS.DROPPED, 'Drop'],
      ];
}

function repopulateStatusSelect(options) {
  const currentValue = statusSelect.value;
  statusSelect.innerHTML = '';
  options.forEach(([value, label]) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    statusSelect.appendChild(option);
  });

  if (options.some(([value]) => value === currentValue)) {
    statusSelect.value = currentValue;
  }
}

function isDoNowEligible() {
  if (statusSelect.value === STATUS.DROPPED) {
    return false;
  }
  if (!timeEstimateInput.value) {
    return false;
  }
  return Number(timeEstimateInput.value || 0) <= DO_NOW_MAX_MINUTES;
}

function openClarifyModal(task) {
  activeTask = task;
  form.reset();
  populateSelect(projectSelect, projects, 'name', 'id', 'No project');
  populateSelect(contextSelect, contexts.filter((context) => !context.archivedAt), 'label', 'label', 'No context');
  modalTitle.textContent = task.title;
  actionableSelect.value = 'yes';
  statusSelect.value = STATUS.NEXT;
  syncClarifyControls();
  toggleModal(true);
  closePalette();
}

function renderInbox() {
  clearElement(list);
  summary.textContent = `${inboxItems.length} items awaiting clarification`;
  emptyState.hidden = inboxItems.length !== 0;

  inboxItems.forEach((task) => {
    const node = cloneTemplate('inbox-task-template');
    node.querySelector('.js-title').textContent = task.title;
    node.querySelector('.js-created').textContent = formatDateTime(task.createdAt);

    const meta = node.querySelector('.js-meta');
    taskMetaFragments(task).forEach((fragment) => {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = fragment;
      meta.appendChild(tag);
    });

    node.querySelector('.js-clarify').addEventListener('click', () => openClarifyModal(task));

    // Tick: reveal an inline date picker; on submit set +tick + wait/due to the
    // picked day so the item resurfaces then and drops off the list until.
    const tickForm = node.querySelector('.js-tick-form');
    const tickDate = node.querySelector('.js-tick-date');
    node.querySelector('.js-tick').addEventListener('click', () => {
      tickForm.hidden = !tickForm.hidden;
      if (!tickForm.hidden) tickDate.focus();
    });
    node.querySelector('.js-tick-cancel').addEventListener('click', () => {
      tickForm.hidden = true;
    });
    tickForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!tickDate.value) return;
      try {
        await api.post(`${apiTaskPath(task.id)}/tick`, { date: tickDate.value });
        await load();
        showBanner(banner, 'Tickler set.', BANNER.SUCCESS);
      } catch (error) {
        showBanner(banner, error.message, BANNER.WARN);
      }
    });

    node.querySelector('.js-done').addEventListener('click', async () => {
      await api.post(`${apiTaskPath(task.id)}/complete`, {});
      await load();
      showBanner(banner, 'Task completed.', BANNER.SUCCESS);
    });

    node.querySelector('.js-defer').addEventListener('click', async () => {
      const nextDate = window.prompt('Defer until (ISO-8601)', task.deferUntil ?? '');
      if (nextDate === null) {
        return;
      }
      await api.patch(apiTaskPath(task.id), { deferUntil: nextDate.trim() || null });
      await load();
    });
    node.querySelector('.js-delete').addEventListener('click', async () => {
      await api.post(`${apiTaskPath(task.id)}/drop`, {});
      await load();
    });

    list.appendChild(node);
  });
}

async function load() {
  try {
    const [inbox, nextProjects, nextContexts] = await Promise.all([
      api.get('/api/v1/tasks/inbox'),
      api.get('/api/v1/projects'),
      api.get('/api/v1/contexts', { include_archived: true }),
    ]);
    inboxItems = inbox.items;
    projects = nextProjects;
    contexts = nextContexts;
    renderInbox();

    const params = new URLSearchParams(window.location.search);
    if (params.get('autoclarify') === '1' && inboxItems[0]) {
      openClarifyModal(inboxItems[0]);
    }
  } catch (error) {
    showBanner(banner, error.message, BANNER.WARN);
  }
}

actionableSelect.addEventListener('change', syncClarifyControls);
statusSelect.addEventListener('change', syncClarifyControls);
timeEstimateInput.addEventListener('input', syncClarifyControls);
// Skip: leave the current item untouched in the inbox and open the next one
// for clarification. Stops (closing the modal) when there are no more items.
skipButton.addEventListener('click', () => {
  if (!activeTask) {
    return;
  }
  const idx = inboxItems.indexOf(activeTask);
  const nextTask = idx === -1 ? null : inboxItems[idx + 1];
  if (nextTask) {
    openClarifyModal(nextTask);
  } else {
    toggleModal(false);
    showBanner(banner, 'Reached the end of the inbox — skipped items remain for next time.', BANNER.SUCCESS);
  }
});

closeButton.addEventListener('click', () => toggleModal(false));
modal.addEventListener('click', (event) => {
  if (event.target === modal) {
    toggleModal(false);
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!activeTask) {
    return;
  }

  try {
    await api.patch(apiTaskPath(activeTask.id), clarifyPayload({ status: statusSelect.value }));
    toggleModal(false);
    await load();
    showBanner(banner, 'Task clarified.', BANNER.SUCCESS);
  } catch (error) {
    showBanner(modalBanner, error.message, BANNER.WARN);
  }
});

doNowButton.addEventListener('click', async () => {
  if (!activeTask) {
    return;
  }

  try {
    await api.patch(
      apiTaskPath(activeTask.id),
      clarifyPayload({ status: STATUS.NEXT, defaultTimeEstimateMinutes: DO_NOW_MAX_MINUTES }),
    );
    await api.post(`${apiTaskPath(activeTask.id)}/complete`, {});
    toggleModal(false);
    await load();
    showBanner(banner, 'Task completed.', BANNER.SUCCESS);
  } catch (error) {
    showBanner(modalBanner, error.message, BANNER.WARN);
  }
});

// Tickle: park the item in the tickler on the picked date (a date is required
// here). Sets +tick + wait/due server-side, so it drops off every list until.
tickButton.addEventListener('click', async () => {
  if (!activeTask) {
    return;
  }
  if (!tickDateInput.value) {
    showBanner(modalBanner, 'Pick a tickler date first.', BANNER.WARN);
    return;
  }
  try {
    await api.post(`${apiTaskPath(activeTask.id)}/tick`, { date: tickDateInput.value });
    toggleModal(false);
    await load();
    showBanner(banner, 'Tickler set.', BANNER.SUCCESS);
  } catch (error) {
    showBanner(modalBanner, error.message, BANNER.WARN);
  }
});

// Done: complete the item straight from the clarify modal, without bucketing.
doneButton.addEventListener('click', async () => {
  if (!activeTask) {
    return;
  }
  try {
    await api.post(`${apiTaskPath(activeTask.id)}/complete`, {});
    toggleModal(false);
    await load();
    showBanner(banner, 'Task completed.', BANNER.SUCCESS);
  } catch (error) {
    showBanner(modalBanner, error.message, BANNER.WARN);
  }
});

function clarifyPayload({ status, defaultTimeEstimateMinutes = null }) {
  const enteredMinutes = form.elements.timeEstimateMinutes.value;
  return {
    status,
    projectId: projectSelect.value || null,
    context: contextSelect.value || null,
    energy: form.elements.energy.value || null,
    timeEstimateMinutes: enteredMinutes ? Number(enteredMinutes) : defaultTimeEstimateMinutes,
    waitingOn: form.elements.waitingOn.value.trim() || null,
    notes: form.elements.notes.value.trim() || null,
  };
}

void load();
