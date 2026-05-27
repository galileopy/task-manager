# Local Task Manager + GTD Helpers

Tags: MVP / prototype · Local-only · Self-contained backend

## Goal

A local-only web app for managing personal tasks with GTD workflow helpers. Single user, single machine, but the data model and API are designed so multi-user can be added later without rewriting the schema.

## Non-goals (MVP)

- Multi-user / shared lists / permissions
- Sync across devices
- Mobile apps or native desktop apps
- Calendar / time-blocking
- Third-party integrations (Linear, GitLab, email)

## Users

One person, running the app on their laptop. The interface is a browser tab. The system is designed so multi-user support could be added later without migrating the user's existing data.

## UI views

1. **Capture** — a single input. On submit, an ephemeral "captured" confirmation appears and fades. A small inbox-count indicator shows how many items are awaiting clarification. The capture surface shows no list. Default landing view.
2. **Inbox** — the full list of unclarified captures. Each item: Clarify / Defer / Delete. Processed in batches.
3. **Clarify modal** — "Is it actionable?" → next action, waiting on, someday/maybe, or drop. Asks for project and context where relevant. A ≤2-minute estimate surfaces a "do it now" shortcut.
4. **Today / Ready** — next actions filtered by active context, available time, and energy.
5. **Projects** — list with outcome, next action, and a "stuck" badge when a project has no next action.
6. **Project detail** — tasks under the project plus an outcome editor.
7. **Waiting on** — flat list across projects, with what's blocking and how old it is.
8. **Someday/Maybe** — flat list.
9. **Tickler** — currently deferred tasks with their return dates.
10. **Weekly review wizard** — Get Clear / Get Current / Get Creative.
11. **Settings → Contexts** — manage the user's context list.

## Out of scope (MVP)

- Search beyond exact-match on title and tags.
- Attachments, file uploads.
- Notifications, email, push.
- Recurring tasks (deferred to v2).
- Time tracking / pomodoro.
- Themes / customizable views.
