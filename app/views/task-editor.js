import { api } from '../api.js';

function ask(message, currentValue = '') {
  return window.prompt(message, currentValue ?? '');
}

export async function editTask(task, { projects = [], contexts = [] } = {}) {
  const availableProjects = projects.map((project) => project.name).join(', ') || 'none';
  const availableContexts = contexts.map((context) => context.label).join(', ') || 'none';

  const title = ask('Title', task.title);
  if (title === null) {
    return false;
  }

  const notes = ask('Notes (leave empty to clear)', task.notes ?? '');
  if (notes === null) {
    return false;
  }

  const status = ask('Status: inbox, next, waiting, someday', task.status);
  if (status === null) {
    return false;
  }

  const projectName = ask(
    `Project name (leave empty to clear). Available: ${availableProjects}`,
    projects.find((project) => project.id === task.projectId)?.name ?? '',
  );
  if (projectName === null) {
    return false;
  }

  const contextLabel = ask(
    `Context label (leave empty to clear). Available: ${availableContexts}`,
    task.context ?? '',
  );
  if (contextLabel === null) {
    return false;
  }

  const energy = ask('Energy: low, medium, high (leave empty to clear)', task.energy ?? '');
  if (energy === null) {
    return false;
  }

  const timeEstimateMinutes = ask(
    'Time estimate in minutes (leave empty to clear)',
    task.timeEstimateMinutes ? String(task.timeEstimateMinutes) : '',
  );
  if (timeEstimateMinutes === null) {
    return false;
  }

  const dueAt = ask('Due date as ISO-8601 (leave empty to clear)', task.dueAt ?? '');
  if (dueAt === null) {
    return false;
  }

  const deferUntil = ask('Defer until as ISO-8601 (leave empty to clear)', task.deferUntil ?? '');
  if (deferUntil === null) {
    return false;
  }

  const waitingOn = ask('Waiting on (leave empty to clear)', task.waitingOn ?? '');
  if (waitingOn === null) {
    return false;
  }

  const priority = ask('Priority: low, normal, high (leave empty to clear)', task.priority ?? '');
  if (priority === null) {
    return false;
  }

  const tags = ask('Tags as comma-separated values (leave empty to clear)', (task.tags ?? []).join(', '));
  if (tags === null) {
    return false;
  }

  const parentTaskId = ask('Parent task id (leave empty to clear)', task.parentTaskId ?? '');
  if (parentTaskId === null) {
    return false;
  }

  const matchingProject = projects.find((project) => project.name === projectName.trim());

  await api.patch(`/api/v1/tasks/${task.id}`, {
    title: title.trim() || task.title,
    notes: notes.trim() || null,
    status: status.trim() || task.status,
    projectId: projectName.trim() ? matchingProject?.id ?? task.projectId : null,
    context: contextLabel.trim() || null,
    energy: energy.trim() || null,
    timeEstimateMinutes: timeEstimateMinutes.trim() ? Number(timeEstimateMinutes) : null,
    dueAt: dueAt.trim() || null,
    deferUntil: deferUntil.trim() || null,
    waitingOn: waitingOn.trim() || null,
    priority: priority.trim() || null,
    tags: tags.trim()
      ? tags
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean)
      : [],
    parentTaskId: parentTaskId.trim() || null,
  });

  return true;
}
