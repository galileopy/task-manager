CREATE TABLE IF NOT EXISTS task (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'local',
  title TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'inbox',
  project_id TEXT,
  context TEXT,
  energy TEXT,
  time_estimate_minutes INTEGER,
  due_at TEXT,
  defer_until TEXT,
  waiting_on TEXT,
  priority TEXT,
  done_at TEXT,
  tags TEXT NOT NULL DEFAULT '[]',
  parent_task_id TEXT,
  recurrence TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS project (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'local',
  name TEXT NOT NULL,
  outcome TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  review_cadence_days INTEGER NOT NULL DEFAULT 7,
  last_reviewed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS context (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'local',
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS event (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'local',
  task_id TEXT,
  project_id TEXT,
  type TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'local',
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO settings (key, owner_id, value) VALUES
  ('aging_inbox_days', 'local', '7'),
  ('aging_waiting_days', 'local', '14'),
  ('aging_someday_days', 'local', '30'),
  ('default_context', 'local', '');
