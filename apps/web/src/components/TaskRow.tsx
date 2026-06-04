import type { ReactNode } from 'react';

// The .task-row shell, as a compound component so callers compose the parts they
// need instead of passing element props. Structure:
//   <TaskRow>
//     <TaskRow.Body>
//       <TaskRow.Title>…</TaskRow.Title>
//       <TaskRow.Meta>…pills/dates…</TaskRow.Meta>
//     </TaskRow.Body>
//     <TaskRow.Actions>…buttons…</TaskRow.Actions>
//   </TaskRow>
// (.t-meta is already muted in CSS, so no per-call muted class is needed.)
function TaskRow({ children }: { children: ReactNode }) {
  return <div className="task-row">{children}</div>;
}

function Body({ children }: { children: ReactNode }) {
  return <div className="grow">{children}</div>;
}

function Title({ children }: { children: ReactNode }) {
  return <div className="t-title">{children}</div>;
}

function Meta({ children }: { children: ReactNode }) {
  return <div className="t-meta">{children}</div>;
}

function Actions({ children }: { children: ReactNode }) {
  return <div className="t-actions">{children}</div>;
}

TaskRow.Body = Body;
TaskRow.Title = Title;
TaskRow.Meta = Meta;
TaskRow.Actions = Actions;

export default TaskRow;
