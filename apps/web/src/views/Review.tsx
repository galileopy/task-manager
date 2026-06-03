import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
        <GetCurrent report={report} onChanged={loadReport} />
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
      {inboxCount === null ? (
        <p className="muted">Loading…</p>
      ) : inboxCount === 0 ? (
        <div className="callout success">Inbox is clear. Continue to step 2.</div>
      ) : (
        <div>
          <p>
            You have <strong>{inboxCount}</strong> unclarified item{inboxCount === 1 ? '' : 's'}.
          </p>
          <Link className="btn" to="/inbox">
            Open inbox →
          </Link>
        </div>
      )}
    </section>
  );
}

function GetCurrent({
  report,
  onChanged,
}: {
  report: WeeklyReport | null;
  onChanged: () => void;
}) {
  const run = useAction();

  if (!report) return <p className="muted">Loading…</p>;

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
        {report.stuck_projects.length === 0 ? (
          <div className="muted">No stuck projects.</div>
        ) : (
          report.stuck_projects.map((p) => (
            <div className="task-row" key={p.id}>
              <div className="grow">
                <div className="t-title">{p.name}</div>
                <div className="t-meta muted">{p.outcome || '(no outcome)'}</div>
              </div>
              <div className="t-actions">
                <Link className="btn ghost sm" to={`/projects/${p.id}`}>
                  Open
                </Link>
              </div>
            </div>
          ))
        )}
      </ReviewCard>

      <ReviewCard
        title="Projects past review cadence"
        caption={`${report.projects_overdue.length}`}
      >
        {report.projects_overdue.length === 0 ? (
          <div className="muted">All projects within cadence.</div>
        ) : (
          report.projects_overdue.map((p) => (
            <div className="task-row" key={p.id}>
              <div className="grow">
                <div className="t-title">{p.name}</div>
                <div className="t-meta muted">
                  last reviewed{' '}
                  {p.last_reviewed_at ? `${ageShort(p.last_reviewed_at)} ago` : 'never'}, cadence{' '}
                  {p.review_cadence_days}d
                </div>
              </div>
              <div className="t-actions">
                <button className="btn success sm" onClick={() => markReviewed(p)}>
                  Mark reviewed
                </button>
                <Link className="btn ghost sm" to={`/projects/${p.id}`}>
                  Open
                </Link>
              </div>
            </div>
          ))
        )}
      </ReviewCard>

      {agingSections.map((s) => (
        <ReviewCard key={s.title} title={s.title} caption={`older than ${s.days}d`}>
          {s.items.length === 0 ? (
            <div className="muted">Nothing past threshold.</div>
          ) : (
            s.items.map((t) => (
              <div className="task-row" key={t.id}>
                <div className="grow">
                  <div className="t-title">{t.title}</div>
                  <div className="t-meta muted">
                    created {t.created_at ? ageShort(t.created_at) : '—'} ago
                  </div>
                </div>
              </div>
            ))
          )}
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
