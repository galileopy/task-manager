# Offline writes (PWA follow-up)

## Context

The [React PWA migration](./pwa-migration.md) Phase 2 ships **read-side** offline
only: app-shell precache + `NetworkFirst` for `GET /api/v1/*`, with mutations
**network-only**. This doc covers the follow-up: make the app usable offline for
*writes* — capture and edit while disconnected, sync on reconnect. Tracked as the
`someday` task on the "React PWA migration" project; promote to `next` after the
migration (Phases 0–4) is stable.

Forward-looking: the offline core (store + outbox + sync) is the same
platform-agnostic layer a future React Native app would reuse, so keep it free of
DOM/web-only APIs.

## Approach

1. **Persisted read cache** — TanStack Query + `persistQueryClient` so reads
   survive reload and render instantly offline.
2. **Write outbox** — mutations pause when offline (`onlineManager` + paused
   mutations) and replay on reconnect; optimistic UI so a capture appears
   immediately.
3. **Client-generated UUIDs (backend change)** — the capture endpoint must accept
   a client-supplied `id` so the optimistic row is stable and replay is
   idempotent. Today the server generates ids; add acceptance of a client id
   (validate it's a UUID; reject/ignore collisions). Edits key off that id.
4. **Conflict policy** — single-user, `127.0.0.1` SQLite → **last-write-wins** is
   sufficient. No vector clocks / merge UI.

## Open decision — local store

- **A) TanStack `persistQueryClient` + a thin `Store` interface.** Back it with
  IndexedDB (`idb-keyval` / Workbox) on web; swap a SQLite/MMKV impl in RN. Lightest;
  reuses the query cache we already have.
- **B) WatermelonDB.** Purpose-built for web + RN sharing with adaptable sync;
  heavier, introduces its own model layer.
- **Rejected: PouchDB** — its value is CouchDB replication; our backend is
  REST + SQLite, so we'd carry revision-tree overhead and still hand-roll sync.

Lean A unless the RN port becomes concrete and we want a shared model layer.

## Risks / watch-items
- SW + outbox must never replay a mutation twice — idempotency rides on the client UUID.
- Reconcile optimistic cache entries with server response on replay (id already matches).
- Don't let the persisted cache serve stale data past a sane max-age.
