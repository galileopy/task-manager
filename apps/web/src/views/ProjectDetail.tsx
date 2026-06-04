import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AsyncResource from '../components/AsyncResource';
import List from '../components/List';
import TaskRow from '../components/TaskRow';
import { useAction } from '../components/Toast';
import { api } from '../lib/api';
import {
  PROJECT_STATUS,
  TASK_STATUS,
  type Project,
  type ProjectStatus,
  type Task,
} from '../lib/types';

const PROJECT_STATUSES: { value: ProjectStatus; label: string }[] = [
  { value: PROJECT_STATUS.active, label: 'active' },
  { value: PROJECT_STATUS.on_hold, label: 'on hold' },
  { value: PROJECT_STATUS.completed, label: 'completed' },
  { value: PROJECT_STATUS.dropped, label: 'dropped' },
];

// Detail for a single project: edit the outcome, change status, and review its
// tasks. Ported from public/views/project-detail.js (now /projects/:id).
export default function ProjectDetail() {
  const { id } = useParams();
  const run = useAction();
  const [project, setProject] = useState<Project | null>(null);
  const [outcome, setOutcome] = useState('');

  const load = useCallback(() => {
    if (!id) return;
    api.project(id).then((p) => {
      setProject(p);
      setOutcome(p.outcome || '');
    });
  }, [id]);

  useEffect(() => load(), [load]);

  if (!id) return null;

  async function changeStatus(status: ProjectStatus) {
    if (await run(() => api.updateProject(id!, { status }), `Project marked ${status}`)) load();
  }

  function saveOutcome() {
    run(() => api.updateProject(id!, { outcome }), 'Saved');
  }

  return (
    <AsyncResource data={project}>
      {(project) => (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Link to="/projects" className="muted" style={{ fontSize: 13 }}>
              ← Back to projects
            </Link>
            <select
              className="input"
              style={{ width: 'auto' }}
              value={project.status}
              onChange={(e) => changeStatus(e.target.value as ProjectStatus)}
            >
              {PROJECT_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <h1 style={{ marginTop: 'var(--sp-5)' }}>{project.name}</h1>

          <div className="card">
            <header>
              <span className="title">Outcome</span>
            </header>
            <div className="body">
              <textarea
                className="input"
                placeholder="What does success look like?"
                value={outcome}
                onChange={(e) => setOutcome(e.target.value)}
              />
              <div
                style={{ marginTop: 'var(--sp-3)', display: 'flex', justifyContent: 'flex-end' }}
              >
                <button className="btn" onClick={saveOutcome}>
                  Save outcome
                </button>
              </div>
            </div>
          </div>

          <div className="section" style={{ marginTop: 'var(--sp-7)' }}>
            <header>
              <h2>Tasks</h2>
            </header>
            <List
              items={project.tasks ?? []}
              empty={<div className="muted">No tasks under this project yet.</div>}
            >
              {(t) => <ProjectTaskRow key={t.id} task={t} />}
            </List>
          </div>
        </div>
      )}
    </AsyncResource>
  );
}

const STATUS_PILL: Record<string, string> = {
  [TASK_STATUS.done]: 'success',
  [TASK_STATUS.dropped]: 'warn',
  [TASK_STATUS.waiting]: 'warning',
};

function ProjectTaskRow({ task: t }: { task: Task }) {
  return (
    <TaskRow>
      <TaskRow.Body>
        <TaskRow.Title>{t.title}</TaskRow.Title>
        <TaskRow.Meta>
          {t.context && <span className="pill info">{t.context}</span>}
          {t.energy && <span className="pill">{t.energy}</span>}
          {t.time_estimate_minutes && <span className="muted">{t.time_estimate_minutes}m</span>}
        </TaskRow.Meta>
      </TaskRow.Body>
      <TaskRow.Actions>
        <span className={`pill ${STATUS_PILL[t.status] || ''}`}>{t.status}</span>
      </TaskRow.Actions>
    </TaskRow>
  );
}
