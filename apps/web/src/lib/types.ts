// Minimal domain types for the web app. Phase 1 keeps these local; a shared
// packages/shared (reused by the api) is a later phase. These mirror the REST
// responses the vanilla views relied on.

export type TaskStatus =
  | 'inbox'
  | 'next'
  | 'waiting'
  | 'someday'
  | 'done'
  | 'dropped';

export type Energy = 'low' | 'medium' | 'high';

export interface Task {
  id: string;
  title: string;
  status: TaskStatus;
  notes?: string | null;
  project_id?: string | null;
  context?: string | null;
  energy?: Energy | null;
  time_estimate_minutes?: number | null;
  due_at?: string | null;
  defer_until?: string | null;
  waiting_on?: string | null;
  tags?: string[];
  created_at?: string;
  updated_at?: string;
}

export interface InboxResponse {
  count: number;
  items: Task[];
}

export interface TodayResponse {
  inbox_count: number;
  ready: Task[];
  overdue: Task[];
  default_context: string | null;
}

export interface Project {
  id: string;
  name: string;
  outcome?: string | null;
  status: string;
  next_action?: Task | null;
  stuck?: boolean;
}

export interface Context {
  id: string;
  name: string;
  active?: boolean;
}
