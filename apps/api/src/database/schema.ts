import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

// Property names are kept snake_case so query results match the JSON shape the
// API already returns (and the schema mirrors drizzle/0001_init.sql exactly).

export const task = sqliteTable('task', {
  id: text('id').primaryKey(),
  owner_id: text('owner_id').notNull().default('local'),
  title: text('title').notNull(),
  notes: text('notes'),
  status: text('status').notNull().default('inbox'),
  project_id: text('project_id'),
  context: text('context'),
  energy: text('energy'),
  time_estimate_minutes: integer('time_estimate_minutes'),
  due_at: text('due_at'),
  defer_until: text('defer_until'),
  waiting_on: text('waiting_on'),
  priority: text('priority'),
  done_at: text('done_at'),
  tags: text('tags', { mode: 'json' }).$type<string[]>().notNull().default([]),
  parent_task_id: text('parent_task_id'),
  recurrence: text('recurrence'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
});

export const project = sqliteTable('project', {
  id: text('id').primaryKey(),
  owner_id: text('owner_id').notNull().default('local'),
  name: text('name').notNull(),
  outcome: text('outcome'),
  status: text('status').notNull().default('active'),
  review_cadence_days: integer('review_cadence_days').notNull().default(7),
  last_reviewed_at: text('last_reviewed_at'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
});

export const context = sqliteTable('context', {
  id: text('id').primaryKey(),
  owner_id: text('owner_id').notNull().default('local'),
  label: text('label').notNull(),
  sort_order: integer('sort_order').notNull().default(0),
  archived_at: text('archived_at'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
});

export const event = sqliteTable('event', {
  id: text('id').primaryKey(),
  owner_id: text('owner_id').notNull().default('local'),
  task_id: text('task_id'),
  project_id: text('project_id'),
  type: text('type').notNull(),
  payload: text('payload', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
  at: text('at').notNull(),
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  owner_id: text('owner_id').notNull().default('local'),
  value: text('value').notNull(),
});

export const schema = { task, project, context, event, settings };

export type Task = typeof task.$inferSelect;
export type Project = typeof project.$inferSelect;
export type Context = typeof context.$inferSelect;
export type TaskEvent = typeof event.$inferSelect;
