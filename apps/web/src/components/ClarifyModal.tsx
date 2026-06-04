import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import {
  ENERGY_LEVELS,
  TASK_STATUS,
  type Context,
  type Energy,
  type Project,
  type Task,
  type TaskStatus,
} from '../lib/types';
import Modal from './Modal';
import { useAction, useToast } from './Toast';

// The clarify decision from public/views/inbox.js — turn an inbox item into a
// next action, waiting item, someday, or drop. Next-action fields and the
// waiting_on field show conditionally; a ≤2-minute estimate offers "do it now".
export default function ClarifyModal({
  task,
  onClose,
  onDone,
}: {
  task: Task;
  onClose: () => void;
  onDone: () => void;
}) {
  const run = useAction();
  const toast = useToast();
  const [projects, setProjects] = useState<Project[]>([]);
  const [contexts, setContexts] = useState<Context[]>([]);

  const [status, setStatus] = useState<TaskStatus>(TASK_STATUS.next);
  const [projectId, setProjectId] = useState('');
  const [context, setContext] = useState('');
  const [energy, setEnergy] = useState('');
  const [time, setTime] = useState('');
  const [due, setDue] = useState('');
  const [waitingOn, setWaitingOn] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    Promise.all([api.projects(), api.contexts(true)])
      .then(([p, c]) => {
        setProjects(p);
        setContexts(c);
      })
      .catch(() => toast('Failed to load projects/contexts', 'error'));
  }, [toast]);

  const minutes = parseInt(time, 10);
  const showTwoMin = status === TASK_STATUS.next && minutes > 0 && minutes <= 2;

  async function doNow() {
    if (await run(() => api.completeTask(task.id), 'Done.')) {
      onClose();
      onDone();
    }
  }

  async function submit() {
    const payload: Partial<Task> = { status };
    if (status === TASK_STATUS.waiting) {
      const w = waitingOn.trim();
      if (!w) {
        toast('waiting_on is required', 'error');
        return;
      }
      payload.waiting_on = w;
    }
    if (status === TASK_STATUS.next) {
      if (projectId) payload.project_id = projectId;
      if (context) payload.context = context;
      if (energy) payload.energy = energy as Energy;
      if (time) payload.time_estimate_minutes = parseInt(time, 10);
      if (due) payload.due_at = new Date(due).toISOString();
    }
    if (notes.trim()) payload.notes = notes.trim();

    if (await run(() => api.clarifyTask(task.id, payload), 'Clarified', 'Clarify failed')) {
      onClose();
      onDone();
    }
  }

  return (
    <Modal
      title="Clarify"
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn" onClick={submit}>
            Save
          </button>
        </>
      }
    >
      <div className="callout">{task.title}</div>

      <label className="field">
        <span className="lbl">Is it actionable?</span>
        <select
          className="input"
          value={status}
          onChange={(e) => setStatus(e.target.value as TaskStatus)}
        >
          <option value={TASK_STATUS.next}>Yes — next action</option>
          <option value={TASK_STATUS.waiting}>Waiting on someone</option>
          <option value={TASK_STATUS.someday}>Someday / Maybe</option>
          <option value={TASK_STATUS.dropped}>Drop it</option>
        </select>
      </label>

      {status === TASK_STATUS.next && (
        <div>
          <div className="row">
            <label className="field">
              <span className="lbl">Project</span>
              <select
                className="input"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
              >
                <option value="">— none —</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="lbl">Context</span>
              <select className="input" value={context} onChange={(e) => setContext(e.target.value)}>
                <option value="">— any —</option>
                {contexts.map((c) => (
                  <option key={c.id} value={c.label}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="row">
            <label className="field">
              <span className="lbl">Energy</span>
              <select className="input" value={energy} onChange={(e) => setEnergy(e.target.value)}>
                <option value="">—</option>
                {ENERGY_LEVELS.map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="lbl">Time estimate (min)</span>
              <input
                className="input"
                type="number"
                min="1"
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </label>
            <label className="field">
              <span className="lbl">Due</span>
              <input
                className="input"
                type="date"
                value={due}
                onChange={(e) => setDue(e.target.value)}
              />
            </label>
          </div>
          {showTwoMin && (
            <div className="callout success" data-region="two-min">
              ≤2 minute task — knock it out now.
              <button className="btn success sm" onClick={doNow} style={{ marginLeft: 8 }}>
                Do it now
              </button>
            </div>
          )}
        </div>
      )}

      {status === TASK_STATUS.waiting && (
        <label className="field">
          <span className="lbl">Waiting on</span>
          <input
            className="input"
            type="text"
            placeholder="Who or what is blocking this?"
            value={waitingOn}
            onChange={(e) => setWaitingOn(e.target.value)}
          />
        </label>
      )}

      <label className="field">
        <span className="lbl">Notes</span>
        <textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
    </Modal>
  );
}
