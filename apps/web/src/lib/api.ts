// Typed port of the vanilla public/api.js fetch client. View-layer concerns
// (escape/flash) are intentionally dropped — React handles escaping, and toasts
// will be a component. Same /api/v1 base; in dev Vite proxies it to :10000.
import type {
  Context,
  InboxResponse,
  Project,
  Settings,
  Task,
  TodayResponse,
  WeeklyReport,
} from './types';

const BASE = '/api/v1';

export class ApiError extends Error {
  status: number;
  problem: unknown;
  constructor(message: string, status: number, problem: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.problem = problem;
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  let body: BodyInit | undefined;
  if (opts.body !== undefined && opts.body !== null) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(`${BASE}${path}`, {
    method: opts.method,
    headers: { ...headers, ...opts.headers },
    body,
  });
  if (res.status === 204) return null as T;
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : await res.text();
  if (!res.ok) {
    const msg =
      (data && (data.detail || data.title)) || res.statusText || 'Request failed';
    throw new ApiError(msg, res.status, data);
  }
  return data as T;
}

type QueryParams = Record<string, string | number | boolean | string[] | undefined | null>;

function qs(params?: QueryParams): string {
  if (!params) return '';
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) v.forEach((x) => usp.append(k, String(x)));
    else usp.set(k, String(v));
  }
  const s = usp.toString();
  return s ? `?${s}` : '';
}

export const api = {
  // tasks
  tasks: (filters?: QueryParams) => request<Task[]>(`/tasks${qs(filters)}`),
  task: (id: string) => request<Task>(`/tasks/${id}`),
  inbox: () => request<InboxResponse>('/tasks/inbox'),
  ready: (filters?: QueryParams) => request<Task[]>(`/tasks/ready${qs(filters)}`),
  today: () => request<TodayResponse>('/tasks/today'),
  createTask: (data: Partial<Task>) =>
    request<Task>('/tasks', { method: 'POST', body: data }),
  updateTask: (id: string, data: Partial<Task>) =>
    request<Task>(`/tasks/${id}`, { method: 'PATCH', body: data }),
  completeTask: (id: string) =>
    request<Task>(`/tasks/${id}/complete`, { method: 'POST' }),
  dropTask: (id: string) =>
    request<Task>(`/tasks/${id}/drop`, { method: 'POST' }),
  clarifyTask: (id: string, data: Partial<Task>) =>
    request<Task>(`/tasks/${id}/clarify`, { method: 'POST', body: data }),

  // projects
  projects: () => request<Project[]>('/projects'),
  project: (id: string) => request<Project>(`/projects/${id}`),
  createProject: (data: Partial<Project>) =>
    request<Project>('/projects', { method: 'POST', body: data }),
  updateProject: (id: string, data: Partial<Project>) =>
    request<Project>(`/projects/${id}`, { method: 'PATCH', body: data }),

  // contexts
  contexts: (activeOnly = false) =>
    request<Context[]>(`/contexts${activeOnly ? '?active_only=true' : ''}`),
  createContext: (data: Partial<Context>) =>
    request<Context>('/contexts', { method: 'POST', body: data }),
  updateContext: (id: string, data: { archived?: boolean } & Partial<Context>) =>
    request<Context>(`/contexts/${id}`, { method: 'PATCH', body: data }),

  // review
  weekly: () => request<WeeklyReport>('/reviews/weekly'),

  // settings
  settings: () => request<Settings>('/settings'),
  updateSettings: (data: Partial<Settings>) =>
    request<Settings>('/settings', { method: 'PATCH', body: data }),
};
