# Tech stack

## Decisions

- **Decision (Backend):** Node + NestJS + REST — TypeScript; resource naming per restfulapi.net.
- **Decision (Frontend):** Vanilla JS + plain HTML — Zero build step.
- **Decision (Recurring tasks):** Reserve `recurrence` field now — Empty in MVP; populated in v2.
- **Decision (Context list):** User-configurable — CRUD from day one.
- **Decision (Persistence):** Drizzle + better-sqlite3 — Typed schema, plain SQL migrations, sync driver.
- **Decision (Validation):** class-validator + class-transformer — Nest-idiomatic DTOs; pipes plug in.

## Stack

| Area | Choice |
| --- | --- |
| Language | TypeScript |
| Runtime | Node.js |
| Framework | NestJS |
| HTTP style | REST — naming per [restfulapi.net/resource-naming](https://restfulapi.net/resource-naming/) |
| Error format | `application/problem+json` (RFC 7807) |
| Validation | `class-validator` + `class-transformer` |
| Database | SQLite via `better-sqlite3` |
| ORM / migrations | Drizzle, migrations under `drizzle/` |
| Static hosting | `@nestjs/serve-static` serving `/public` |
| Frontend | Vanilla JS + plain HTML, native ES modules, no build step |
| Module system | CommonJS (Nest CLI default — more stable for plugins and tooling) |
| Package manager | pnpm |
| Testing | Jest (unit + e2e) |
| Lint / format | ESLint + Prettier |
| Logging | Nest `Logger`, console only |
| Auth | None — `owner_id="local"` hard-coded |
| API versioning | URI versioning — all endpoints mounted under `/api/v1/...` from day one |

## Conventions

- One Nest module per resource: `task`, `project`, `context`, `event`.
- Controllers parse DTOs and delegate; rules live in services.
- Plural-noun paths, no verbs in CRUD URIs; non-CRUD actions as sub-resources (`POST /api/v1/tasks/{id}/complete`, `/drop`).
- Filtering via query params (`?status=&context=&project_id=`); paging/sorting added only when a screen needs them.
- Global exception filter maps `HttpException` → RFC 7807.
- Browser talks to server only via `fetch /api/v1/*`; `localStorage` is for UI preferences only, never task data.

## MVP-only constraints

- `recurrence` column on `task` is reserved (nullable JSON); writes that set it are rejected.
- Contexts are user-CRUD from day one (`GET/POST/PATCH /api/v1/contexts`); archived rows remain readable.
- Every row carries `owner_id`, `created_at`, `updated_at`; queries filter by `owner_id="local"`.
