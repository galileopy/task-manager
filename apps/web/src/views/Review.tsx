import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AsyncResource from '../components/AsyncResource';
import List from '../components/List';
import TaskRow from '../components/TaskRow';
import { useAction } from '../components/Toast';
import { api } from '../lib/api';
import { ageShort } from '../lib/format';
import type { Project, Task, WeeklyReport } from '../lib/types';

const STORAGE_KEY = 'tm.review.step';

// Weekly review wizard — two passes: Get Clear (process inbox) then Get Current
// (review what's open). The active step persists in localStorage. Ported from
// public/views/review.js.
export default function Review() {
  const [step, setStep] = useState<number>(
    () => Number(localStorage.getItem(STORAGE_KEY)) || 1,
  );
  const [inboxCount, setInboxCount] = useState<number | null>(null);
  const [report, setReport] = useState<WeeklyReport | null>(null);

  const loadReport = useCallback(() => {
    api.weekly().then(setReport);
  }, []);

  useEffect(() => {
    api.inbox().then((r) => setInboxCount(r.count));
    loadReport();
  }, [loadReport]);

  function goToStep(n: number) {
    setStep(n);
    localStorage.setItem(STORAGE_KEY, String(n));
  }

  function reset() {
    localStorage.removeItem(STORAGE_KEY);
    setStep(1);
  }

  return (
    <div>
      <div className="eyebrow">Reflect</div>
      <h1>Weekly review</h1>
      <p className="muted">
        Two passes: Get Clear (process inbox), then Get Current (review what's open).
      </p>

      <div className="toolbar">
        <button className={step === 1 ? 'btn' : 'btn ghost'} onClick={() => goToStep(1)}>
          1 · Get Clear
        </button>
        <button className={step === 2 ? 'btn' : 'btn ghost'} onClick={() => goToStep(2)}>
          2 · Get Current
        </button>
        <div className="spacer" />
        <button className="btn ghost" onClick={reset}>
          Reset wizard
        </button>
      </div>

      {step === 1 ? (
        <GetClear inboxCount={inboxCount} />
      ) : (
        <AsyncResource data={report}>
          {(report) => <GetCurrent report={report} onChanged={loadReport} />}
        </AsyncResource>
      )}
    </div>
  );
}

function GetClear({ inboxCount }: { inboxCount: number | null }) {
  return (
    <section className="section">
      <header>
        <h2>Get Clear</h2>
      </header>
      <div className="callout info">
        Process every inbox item — clarify or defer until the inbox is empty.
      </div>
      <AsyncResource data={inboxCount}>
        {(count) =>
          count === 0 ? (
            <div className="callout success">Inbox is clear. Continue to step 2.</div>
          ) : (
            <div>
              <p>
                You have <strong>{count}</strong> unclarified item{count === 1 ? '' : 's'}.
              </p>
              <Link className="btn" to="/inbox">
                Open inbox →
              </Link>
            </div>
          )
        }
      </AsyncResource>
    </section>
  );
}

function GetCurrent({
  report,
  onChanged,
}: {
  report: WeeklyReport;
  onChanged: () => void;
}) {
  const run = useAction();

  async function markReviewed(p: Project) {
    const ok = await run(
      () => api.updateProject(p.id, { last_reviewed_at: new Date().toISOString() }),
      'Marked reviewed',
    );
    if (ok) onChanged();
  }

  const agingSections: { title: string; items: Task[]; days: number }[] = [
    { title: 'Aging inbox', items: report.aging_inbox, days: report.thresholds.inbox_days },
    { title: 'Aging waiting', items: report.aging_waiting, days: report.thresholds.waiting_days },
    { title: 'Aging someday', items: report.aging_someday, days: report.thresholds.someday_days },
  ];

  return (
    <section className="section">
      <header>
        <h2>Get Current</h2>
      </header>

      <ReviewCard title="Stuck projects" caption={`${report.stuck_projects.length}`}>
        <List
          items={report.stuck_projects}
          empty={<div className="muted">No stuck projects.</div>}
        >
          {(p) => (
            <TaskRow key={p.id}>
              <TaskRow.Body>
                <TaskRow.Title>{p.name}</TaskRow.Title>
                <TaskRow.Meta>{p.outcome || '(no outcome)'}</TaskRow.Meta>
              </TaskRow.Body>
              <TaskRow.Actions>
                <Link className="btn ghost sm" to={`/projects/${p.id}`}>
                  Open
                </Link>
              </TaskRow.Actions>
            </TaskRow>
          )}
        </List>
      </ReviewCard>

      <ReviewCard
        title="Projects past review cadence"
        caption={`${report.projects_overdue.length}`}
      >
        <List
          items={report.projects_overdue}
          empty={<div className="muted">All projects within cadence.</div>}
        >
          {(p) => (
            <TaskRow key={p.id}>
              <TaskRow.Body>
                <TaskRow.Title>{p.name}</TaskRow.Title>
                <TaskRow.Meta>
                  last reviewed{' '}
                  {p.last_reviewed_at ? `${ageShort(p.last_reviewed_at)} ago` : 'never'}, cadence{' '}
                  {p.review_cadence_days}d
                </TaskRow.Meta>
              </TaskRow.Body>
              <TaskRow.Actions>
                <button className="btn success sm" onClick={() => markReviewed(p)}>
                  Mark reviewed
                </button>
                <Link className="btn ghost sm" to={`/projects/${p.id}`}>
                  Open
                </Link>
              </TaskRow.Actions>
            </TaskRow>
          )}
        </List>
      </ReviewCard>

      {agingSections.map((s) => (
        <ReviewCard key={s.title} title={s.title} caption={`older than ${s.days}d`}>
          <List items={s.items} empty={<div className="muted">Nothing past threshold.</div>}>
            {(t) => (
              <TaskRow key={t.id}>
                <TaskRow.Body>
                  <TaskRow.Title>{t.title}</TaskRow.Title>
                  <TaskRow.Meta>
                    created {t.created_at ? ageShort(t.created_at) : '—'} ago
                  </TaskRow.Meta>
                </TaskRow.Body>
              </TaskRow>
            )}
          </List>
        </ReviewCard>
      ))}
    </section>
  );
}

function ReviewCard({
  title,
  caption,
  children,
}: {
  title: string;
  caption: string;
  children: React.ReactNode;
}) {
  return (
    <div className="card">
      <header>
        <span className="title">{title}</span>
        <span className="caption">{caption}</span>
      </header>
      <div className="body">{children}</div>
    </div>
  );
}
