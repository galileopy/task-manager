// Minimal domain types for the web app. Phase 1 keeps these local; a shared
// packages/shared (reused by the api) is a later phase. These mirror the REST
// responses the vanilla views relied on.

export const TASK_STATUS = {
  inbox: 'inbox',
  next: 'next',
  waiting: 'waiting',
  someday: 'someday',
  done: 'done',
  dropped: 'dropped',
} as const;
export type TaskStatus = (typeof TASK_STATUS)[keyof typeof TASK_STATUS];

export const ENERGY_LEVELS = ['low', 'medium', 'high'] as const;
export type Energy = (typeof ENERGY_LEVELS)[number];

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

export const PROJECT_STATUS = {
  active: 'active',
  on_hold: 'on_hold',
  completed: 'completed',
  dropped: 'dropped',
} as const;
export type ProjectStatus = (typeof PROJECT_STATUS)[keyof typeof PROJECT_STATUS];

export interface Project {
  id: string;
  name: string;
  outcome?: string | null;
  status: ProjectStatus;
  next_action?: Task | null;
  stuck?: boolean;
  tasks?: Task[];
  last_reviewed_at?: string | null;
  review_cadence_days?: number;
}

export interface Context {
  id: string;
  label: string;
  sort_order?: number;
  archived_at?: string | null;
}

export interface Settings {
  aging_inbox_days?: number;
  aging_waiting_days?: number;
  aging_someday_days?: number;
  default_context?: string | null;
  [key: string]: unknown;
}

export interface WeeklyReport {
  stuck_projects: Project[];
  projects_overdue: Project[];
  aging_inbox: Task[];
  aging_waiting: Task[];
  aging_someday: Task[];
  thresholds: {
    inbox_days: number;
    waiting_days: number;
    someday_days: number;
  };
}
