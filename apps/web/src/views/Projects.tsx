import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AsyncResource from '../components/AsyncResource';
import EmptyState from '../components/EmptyState';
import List from '../components/List';
import Modal from '../components/Modal';
import { useAction, useToast } from '../components/Toast';
import { api } from '../lib/api';
import { PROJECT_STATUS, type Project } from '../lib/types';

// Projects — outcomes that group tasks. Each card shows status, a stuck flag, the
// outcome, and the next action. Ported from public/views/projects.js.
export default function Projects() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    api.projects().then(setProjects);
  }, []);

  useEffect(() => load(), [load]);

  return (
    <div>
      <div className="eyebrow">Organize</div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h1>Projects</h1>
        <button className="btn" onClick={() => setCreating(true)}>
          + New project
        </button>
      </div>

      <AsyncResource data={projects}>
        {(projects) => (
          <List
            items={projects}
            empty={
              <EmptyState heading="No projects yet.">
                Group related tasks under an outcome.
              </EmptyState>
            }
          >
            {(p) => <ProjectCard key={p.id} project={p} />}
          </List>
        )}
      </AsyncResource>

      {creating && (
        <NewProjectModal
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            load();
          }}
        />
      )}
    </div>
  );
}

function ProjectCard({ project: p }: { project: Project }) {
  return (
    <div className="card">
      <header>
        <span className="title">{p.name}</span>
        <span className="meta">
          <span className={`pill ${p.status === PROJECT_STATUS.active ? '' : 'warning'}`}>
            {p.status}
          </span>
          {p.stuck && <span className="pill warn"> stuck</span>}
        </span>
      </header>
      <div className="body">
        <div className="outcome muted">{p.outcome || 'No outcome set.'}</div>
        <div className="next" style={{ marginTop: 'var(--sp-3)' }}>
          {p.next_action ? (
            <>
              <span className="eyebrow">Next action</span>
              <div className="strong" style={{ marginTop: 4 }}>
                {p.next_action.title}
              </div>
            </>
          ) : (
            p.status === PROJECT_STATUS.active && (
              <span className="pill warn">No next action — stuck</span>
            )
          )}
        </div>
      </div>
      <div className="actions">
        <Link className="btn ghost sm" to={`/projects/${p.id}`}>
          Open
        </Link>
      </div>
    </div>
  );
}

function NewProjectModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const run = useAction();
  const toast = useToast();
  const [name, setName] = useState('');
  const [outcome, setOutcome] = useState('');

  async function submit() {
    if (!name.trim()) {
      toast('Name required', 'error');
      return;
    }
    const ok = await run(
      () => api.createProject({ name: name.trim(), outcome: outcome.trim() || undefined }),
      'Project created',
    );
    if (ok) onCreated();
  }

  return (
    <Modal
      title="New project"
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn" onClick={submit}>
            Create
          </button>
        </>
      }
    >
      <label className="field">
        <span className="lbl">Name</span>
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span className="lbl">Outcome</span>
        <textarea
          className="input"
          placeholder="What does done look like?"
          value={outcome}
          onChange={(e) => setOutcome(e.target.value)}
        />
      </label>
    </Modal>
  );
}
