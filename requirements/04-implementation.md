# Implementation guidelines

Concrete shape for the build — runtime, data, API, frontend layout. The functional spec drives behaviour; this page records the *how*.

# Backend

## Runtime

- Single Node process (NestJS) serving JSON on `/api/v1/*` and static files from `/public` via `@nestjs/serve-static`, on `localhost:<port>`.
- SQLite file as the store (`~/.local/share/<app>/db.sqlite` by default), accessed through Drizzle + `better-sqlite3`.
- Started with `task-ui` (placeholder name), prints the URL, opens the browser.
- One Nest module per resource — `task`, `project`, `context`, `event` — each with controller, service, repository.
- All error responses use `application/problem+json` (RFC 7807) via a global exception filter.

## Data model

All tables include `created_at`, `updated_at`, `owner_id` (default `"local"` in MVP). Logical `uuid` and `timestamp` columns map to SQLite `TEXT` (ISO-8601 for timestamps) in the Drizzle schema; `json`-typed columns use Drizzle's `text({ mode: 'json' })`.

### task

| field | type | notes |
| --- | --- | --- |
| `id` | uuid | primary key |
| `owner_id` | text | future multi-tenant key |
| `title` | text | required, ≤200 chars |
| `notes` | text | optional, markdown |
| `status` | enum | `inbox`, `next`, `waiting`, `someday`, `done`, `dropped` |
| `project_id` | uuid? | nullable |
| `context` | text? | e.g. `@laptop`, `@calls`, `@errands` (configurable) |
| `energy` | enum? | `low`, `medium`, `high` |
| `time_estimate_minutes` | int? | nullable |
| `due_at` | timestamp? | nullable |
| `defer_until` | timestamp? | tickler; hidden from active views until this date |
| `waiting_on` | text? | free-form: who/what is blocking |
| `priority` | enum? | `low`, `normal`, `high` |
| `done_at` | timestamp? | set on completion |
| `tags` | text[] | JSON column in SQLite |
| `parent_task_id` | uuid? | sub-tasks |
| `recurrence` | json? | reserved for v2; always null in MVP — writes that set it are rejected |

### project

| field | type | notes |
| --- | --- | --- |
| `id` | uuid | |
| `owner_id` | text | |
| `name` | text | |
| `outcome` | text? | GTD "successful outcome" — one sentence describing done |
| `status` | enum | `active`, `on_hold`, `completed`, `dropped` |
| `review_cadence_days` | int | default 7 |
| `last_reviewed_at` | timestamp? | |

### context

| field | type | notes |
| --- | --- | --- |
| `id` | uuid | |
| `owner_id` | text | |
| `label` | text | e.g. `@laptop` |
| `sort_order` | int | for display |
| `archived_at` | timestamp? | soft-delete |

### event (audit / activity log)

| field | type | notes |
| --- | --- | --- |
| `id` | uuid | |
| `owner_id` | text | |
| `task_id` | uuid? | |
| `project_id` | uuid? | |
| `type` | text | `created`, `status_changed`, `clarified`, `deferred`, `completed`, ... |
| `payload` | json | before/after for changes |
| `at` | timestamp | |

The event log exists from day one so the weekly review and any future webhooks/sync feature have something to read.

## API surface

All endpoints live under `/api/v1`; the next breaking change bumps to `/api/v2`. Errors use `application/problem+json`.

- `GET /api/v1/tasks?status=&context=&project_id=&due_before=&tag=` — repeatable `tag` param
- `POST /api/v1/tasks` — capture
- `PATCH /api/v1/tasks/{id}` — clarify, edit, status change, defer
- `POST /api/v1/tasks/{id}/complete`
- `POST /api/v1/tasks/{id}/drop`
- `GET /api/v1/tasks/inbox` — capture screen (count + list)
- `GET /api/v1/tasks/ready?context=&max_energy=&max_minutes=` — engage view (FR-008)
- `GET /api/v1/tasks/today` — daily check-in (FR-010)
- `GET /api/v1/projects`, `POST /api/v1/projects`, `PATCH /api/v1/projects/{id}`
- `GET /api/v1/contexts`, `POST /api/v1/contexts`, `PATCH /api/v1/contexts/{id}` — labels are CRUD-able from day one; archived rows stay readable
- `GET /api/v1/reviews/weekly` — stuck projects, aging items
- `GET /api/v1/events?task_id=&project_id=`

## Portability to multi-user later

- `owner_id` on every row from day one.
- API endpoints already filter by owner (constant `"local"` in MVP); swap the constant for an auth-derived value later.
- Event log present from day one for future webhooks / sync.
- Plain SQL schema; SQLite → Postgres is a dump-restore plus connection string change.
- No filesystem-specific concurrency assumptions; all writes go through the service.

# Frontend

Static HTML pages plus vanilla JS as native ES modules, served by `@nestjs/serve-static` from `/public`. No build step.

## At a glance

| Area | Choice |
| --- | --- |
| Page model | Multi-page — one HTML file per top-level view |
| Routing | N/A — the browser handles URLs natively |
| HTTP layer | Thin `api.js` wrapper around `fetch` — owns headers, base URL, problem+json parsing |
| State | Re-fetch on view switch; server is truth, no client-side cache of task data |
| Rendering | `<template>` cloning — markup in HTML, JS fills slots |
| Form validation | Client + server — server is authoritative; client mirrors rules for UX |
| CSS | Shared `public/app.css` for component rules; `assets/index.css` tokens; per-page `<style>` for view-specific quirks only |
| `/public` layout | Nested by view (e.g. `/public/views/inbox.js`) |
| Browser floor | Latest evergreen + Safari N-2 / Firefox ESR — avoid bleeding-edge syntax |
| Navigation | Single global hotkey `Cmd+.` / `Ctrl+.` opens a command palette (FR-017); no per-letter shortcuts |
| Palette catalog | Static — `public/commands.js` exports the full command list; every page imports it |

## Decisions in detail

### IMPL-FE-01 — Page model

One `index.html` swapping panes via JS, or one HTML file per top-level view.

**Decision:** Multi-page — `/inbox.html`, `/today.html` — independent files, full reload between views.

### IMPL-FE-02 — View routing

How views are addressed in the URL bar.

**Decision:** N/A — multi-page — Browser handles URLs natively.

### IMPL-FE-03 — HTTP client layer

Where `fetch` calls live and how problem+json errors get parsed.

**Decision:** Thin api.js wrapper — One module owns headers, problem+json parsing, base URL.

### IMPL-FE-04 — State and caching

Whether the browser keeps an in-memory cache or re-fetches on every view switch. Tech stack already forbids using `localStorage` for task data.

**Decision:** Re-fetch on view switch — Simple, server is truth, no invalidation work.

### IMPL-FE-05 — Rendering style

How JSON becomes DOM.

**Decision:** `<template>` cloning — Markup stays in HTML; JS fills slots. No escaping risk.

### IMPL-FE-06 — Form validation

Where input is checked. Server validation runs regardless via `class-validator`.

**Decision:** Client + server — UX-nicety on the client; server still authoritative.

### IMPL-FE-07 — CSS organization

How styles are split between shared tokens and the running app. With multi-page, every HTML file (`inbox.html`, `today.html`, …) needs the design tokens plus whatever component rules its view uses. A second stylesheet at `public/app.css` holds the component rules every view reuses (cards, modals, action bars, form layout); per-page `<style>` blocks shrink to view-specific quirks. With nested `/public` and an mpa, `app.css` cuts duplication for one extra file.

**Decision:** Shared app.css — A second stylesheet with component rules for the app.

### IMPL-FE-08 — /public layout

How static assets are organized on disk.

**Decision:** Nested by view — `/public/views/inbox.js`, `/public/views/today.js`.

### IMPL-FE-09 — Browser support floor

What browsers the code is allowed to assume.

**Decision:** Evergreen + Safari N-2 / Firefox ESR — Avoid the newest syntax; keep transpile-free intact.

### IMPL-FE-10 — Command palette catalog

Per FR-017, navigation is driven by one hotkey (`Cmd+.` / `Ctrl+.`) opening a typed command palette. The catalog of commands lives in a single file at `public/commands.js` that exports the full list — label, optional keywords, URL or inline handler. The palette renders directly from this list; every page imports the same module, so the same palette content shows up everywhere.

**Decision:** Static catalog — `public/commands.js` exports the full list; every page imports it.
