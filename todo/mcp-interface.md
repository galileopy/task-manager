# MCP interface

## Context

Expose the task manager over the **Model Context Protocol** so an AI client can
drive the GTD workflow. Built following the repo's own `mcp-stencil.md`: one
DI'd class per tool implementing `IServerTool`, assembled in a composition root,
served over **Streamable HTTP**. Embedded in the existing Nest app (tools reuse
the existing services via Nest DI); it moves with `src/` when the monorepo split
happens (see pwa-migration.md Phase 0).

## What exists

- **Endpoint:** `POST /mcp`, **stateless** Streamable HTTP
  (`sessionIdGenerator: undefined`, `enableJsonResponse: true`) — a fresh
  `McpServer` + transport per request. GET/DELETE return 405.
- **Contract:** `src/mcp/types/server-tool.ts` (`IServerTool` + `jsonResult`).
- **Composition root:** `src/mcp/mcp.service.ts` builds the tool inventory with
  injected services and hands out a server per request.
- **Transport/controller:** `src/mcp/mcp.controller.ts`.
- **Module:** `src/mcp/mcp.module.ts` (imports Task/Project/Context/Review modules);
  registered in `src/app.module.ts`.
- **Tools (10):** `capture_task`, `list_tasks`, `get_inbox`, `clarify_task`,
  `complete_task`, `get_ready`, `get_today`, `list_projects`, `list_contexts`,
  `weekly_review`.
- **Deps added:** `@modelcontextprotocol/sdk` (1.29), `zod` (4), `@types/express`.
- **tsconfig:** `paths` maps `@modelcontextprotocol/sdk/*` →
  `node_modules/@modelcontextprotocol/sdk/dist/cjs/*` so the SDK's `exports`-only
  subpaths resolve under the project's classic `node` module resolution
  (compile-time only; the emitted `require` keeps the real specifier).

## Adding a tool (per the stencil)

1. New file under `src/mcp/tools/`, class implements `IServerTool`.
2. `name` snake_case + unique; `description` lists Parameters/Returns; every
   `inputSchema` field has `.describe(...)`.
3. All deps via constructor; `execute` returns `jsonResult(...)`.
4. Append one line to the `tools` array in `mcp.service.ts`.

## Follow-ups
- ~~More tools: `update_task`, `drop_task`, `get_task`, `create_project`,
  `update_project`, contexts CRUD, settings read/update.~~ **Done** — full API↔MCP
  parity at 21 tools (task/project/context/settings/events CRUD + the GTD reads).
- Decide auth/exposure when this is reachable beyond localhost (today: single
  owner `"local"`, bound to 127.0.0.1).
- Optional: MCP resources (read-only) for e.g. the weekly report.

## Verify
Run the api, then:
```
curl -s -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -X POST http://127.0.0.1:10000/mcp \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```
Then `tools/call` with `{"name":"capture_task","arguments":{"title":"..."}}` and
confirm via `get_inbox`.
