const BASE = '/api/v1';

async function request(path, opts = {}) {
  const url = `${BASE}${path}`;
  const headers = { 'Accept': 'application/json' };
  let body = opts.body;
  if (body && typeof body === 'object' && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const res = await fetch(url, { ...opts, headers: { ...headers, ...(opts.headers || {}) }, body });
  if (res.status === 204) return null;
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : await res.text();
  if (!res.ok) {
    const msg = (data && (data.detail || data.title)) || res.statusText;
    const err = new Error(msg);
    err.status = res.status;
    err.problem = data;
    throw err;
  }
  return data;
}

function qs(params) {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) v.forEach(x => usp.append(k, x));
    else usp.set(k, v);
  }
  const s = usp.toString();
  return s ? `?${s}` : '';
}

export const api = {
  // tasks
  tasks: (filters) => request(`/tasks${qs(filters)}`),
  task: (id) => request(`/tasks/${id}`),
  inbox: () => request('/tasks/inbox'),
  ready: (filters) => request(`/tasks/ready${qs(filters)}`),
  today: () => request('/tasks/today'),
  createTask: (data) => request('/tasks', { method: 'POST', body: data }),
  updateTask: (id, data) => request(`/tasks/${id}`, { method: 'PATCH', body: data }),
  completeTask: (id) => request(`/tasks/${id}/complete`, { method: 'POST' }),
  dropTask: (id) => request(`/tasks/${id}/drop`, { method: 'POST' }),
  clarifyTask: (id, data) => request(`/tasks/${id}/clarify`, { method: 'POST', body: data }),

  // projects
  projects: () => request('/projects'),
  project: (id) => request(`/projects/${id}`),
  createProject: (data) => request('/projects', { method: 'POST', body: data }),
  updateProject: (id, data) => request(`/projects/${id}`, { method: 'PATCH', body: data }),

  // contexts
  contexts: (activeOnly = false) => request(`/contexts${activeOnly ? '?active_only=true' : ''}`),
  createContext: (data) => request('/contexts', { method: 'POST', body: data }),
  updateContext: (id, data) => request(`/contexts/${id}`, { method: 'PATCH', body: data }),

  // events
  events: (filters) => request(`/events${qs(filters)}`),

  // review
  weekly: () => request('/reviews/weekly'),

  // settings
  settings: () => request('/settings'),
  updateSettings: (data) => request('/settings', { method: 'PATCH', body: data }),
};

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escape(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => HTML_ESCAPES[c]);
}

export function flash(message, kind = '') {
  let el = document.querySelector('.flash');
  if (!el) {
    el = document.createElement('div');
    el.className = 'flash';
    document.body.appendChild(el);
  }
  el.className = `flash ${kind}`;
  el.textContent = message;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove('show'), 2500);
}
