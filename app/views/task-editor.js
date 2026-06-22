import { api } from '../api.js';

// Sentinel returned by the prompt sequence when the user cancels any field.
const CANCELLED = Symbol('cancelled');

const tasksPath = (id) => `/api/v1/tasks/${id}`;

export async function editTask(task, { projects = [], contexts = [] } = {}) {
  const edits = collectEdits(task, { projects, contexts });
  if (edits === CANCELLED) {
    return false;
  }

  await api.patch(tasksPath(task.id), buildPayload(task, edits, projects));
  return true;
}

// Runs the full prompt sequence. Returns CANCELLED if the user dismisses any
// prompt (preserving the original "cancel anywhere aborts the whole edit").
function collectEdits(task, { projects, contexts }) {
  const availableProjects = projects.map((project) => project.name).join(', ') || 'none';
  const availableContexts = contexts.map((context) => context.label).join(', ') || 'none';
  const currentProjectName = projects.find((project) => project.id === task.projectId)?.name ?? '';

  const fields = [
    ['title', 'Title', task.title],
    ['notes', 'Notes (leave empty to clear)', task.notes ?? ''],
    ['status', 'Status: inbox, next, waiting, someday', task.status],
    ['projectName', `Project name (leave empty to clear). Available: ${availableProjects}`, currentProjectName],
    ['contextLabel', `Context label (leave empty to clear). Available: ${availableContexts}`, task.context ?? ''],
    ['energy', 'Energy: low, medium, high (leave empty to clear)', task.energy ?? ''],
    ['timeEstimateMinutes', 'Time estimate in minutes (leave empty to clear)', task.timeEstimateMinutes ? String(task.timeEstimateMinutes) : ''],
    ['dueAt', 'Due date as ISO-8601 (leave empty to clear)', task.dueAt ?? ''],
    ['deferUntil', 'Defer until as ISO-8601 (leave empty to clear)', task.deferUntil ?? ''],
    ['waitingOn', 'Waiting on (leave empty to clear)', task.waitingOn ?? ''],
    ['priority', 'Priority: low, normal, high (leave empty to clear)', task.priority ?? ''],
    ['tags', 'Tags as comma-separated values (leave empty to clear)', (task.tags ?? []).join(', ')],
    ['parentTaskId', 'Parent task id (leave empty to clear)', task.parentTaskId ?? ''],
  ];

  const edits = {};
  for (const [key, message, currentValue] of fields) {
    const answer = ask(message, currentValue);
    if (answer === null) {
      return CANCELLED;
    }
    edits[key] = answer;
  }
  return edits;
}

function ask(message, currentValue = '') {
  return window.prompt(message, currentValue ?? '');
}

function buildPayload(task, edits, projects) {
  const matchingProject = projects.find((project) => project.name === edits.projectName.trim());
  return {
    title: edits.title.trim() || task.title,
    notes: edits.notes.trim() || null,
    status: edits.status.trim() || task.status,
    projectId: edits.projectName.trim() ? matchingProject?.id ?? task.projectId : null,
    context: edits.contextLabel.trim() || null,
    energy: edits.energy.trim() || null,
    timeEstimateMinutes: edits.timeEstimateMinutes.trim() ? Number(edits.timeEstimateMinutes) : null,
    dueAt: edits.dueAt.trim() || null,
    deferUntil: edits.deferUntil.trim() || null,
    waitingOn: edits.waitingOn.trim() || null,
    priority: edits.priority.trim() || null,
    tags: parseTags(edits.tags),
    parentTaskId: edits.parentTaskId.trim() || null,
  };
}

function parseTags(raw) {
  if (!raw.trim()) {
    return [];
  }
  return raw
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}
