# Handoff: MCP server for the task-manager

> **Status (2026-06-05): COMPLETE.** All seven tools, the composition root, and
> the `server.mjs` wiring are in place; deps installed; verified end-to-end
> against the live launchd service on `http://localhost:1024/mcp` (initialize
> names `taskwarrior-mcp`, `tools/list` returns 7, read + write tools exercised
> against real Taskwarrior data). The sections below are kept as the build record.
>
> **Update (2026-07-07):** added `modify_task` (set/clear description, project,
> priority, due, wait; add/remove tags) and `delete_task` (GTD drop → status
> "deleted"), both backed by existing `TaskService.modify`/`delete`. `tools/list`
> now returns **9**. Verified create→modify→clear→delete on a throwaway task.
>
> **Update (2026-07-20):** added the GTD workflow verbs `gtd_capture` (inbox
> drop, +in, no decisions), `gtd_clarify` (sort +in into next/waiting/someday +
> project/waitingOn), and `gtd_tickle` (defer with +tick + wait/due). Logic in
> `TaskService.capture/clarify/tickle`; exposed on both transports (the three
> tools + `POST /api/v1/gtd/{capture,clarify,tickle}`). `tools/list` now returns
> **12**. Also grew `list_tasks` with `search`/`fields`/`offset`.
>
> **Relocation (2026-06-19):** the MCP core moved out of this app into the sibling
> `../tasks-mcp/` (`server.mjs` = `buildServer`/`registerMcp`, `bin.mjs` = stdio
> entry, plus `services/`, `tools/`, `types/`). This dashboard now imports
> `registerMcp`/`TaskService` from `../tasks-mcp/`; the same core is also installed
> as a standalone stdio MCP via `claude mcp add tasks`. The historical paths below
> (`html/server`, `mcp/index.mjs`) predate both the promotion of this app to
> `tasks-server/` and that extraction — read them as the original build record.

Goal: expose the Taskwarrior task manager as an MCP server, embedded in the
existing Express app (`server.mjs`) as a Streamable-HTTP endpoint at `POST /mcp`.
Built to the "MCP Server Stencil" — one class per tool, deps injected, a single
composition root. Adapted to this repo's stack: ESM `.mjs`, not TypeScript;
JSDoc stands in for the `IServerTool` interface.

## Layout (current, post-relocation)

```
tasks-mcp/                        ← standalone MCP core (also the stdio `tasks` server)
  server.mjs                      ← composition root: buildServer + registerMcp(app)
  bin.mjs                         ← stdio entrypoint (StdioServerTransport)
  package.json                    ← @modelcontextprotocol/sdk, express, zod
  types/IServerTool.mjs           ← JSDoc typedef
  services/TaskService.mjs        ← wraps the `task` CLI
  tools/
    ListTasksTool.mjs  AddTaskTool.mjs  CompleteTaskTool.mjs
    StartTaskTool.mjs  StopTaskTool.mjs  AnnotateTaskTool.mjs
    ListProjectsTool.mjs

tasks-server/                     ← this app (the dashboard)
  server.mjs                      ← imports registerMcp + TaskService from ../tasks-mcp
  views/
```

The original build target had everything under `html/server/mcp/`; the rest of
this doc still uses those paths.

## Done

- **`services/TaskService.mjs`** — single dependency the tools share. Methods:
  `export(filter)`, `list({status,project,tag,limit})`, `add(description, opts)`,
  `done(uuid)`, `start(uuid)`, `stop(uuid)`, `annotate(uuid, note)`, `projects()`.
  Uses `execFile` (no shell → no injection), reads `TASK_BIN` / `TASKRC` from env
  with the same defaults as `server.mjs` (`.taskrc` at the repo root). `add()`
  parses `Created task <id>` from stdout and re-exports the row so the tool can
  return the full task including its uuid.
- **`types/IServerTool.mjs`** — JSDoc `@typedef` for the tool shape (name,
  description, inputSchema, execute). Documentation only.
- **`tools/ListTasksTool.mjs`** (`list_tasks`) and **`tools/AddTaskTool.mjs`**
  (`add_task`) — full pattern reference. Copy these for the remaining tools.

## TODO — remaining tools

Each is a near-clone of `ListTasksTool`. Constructor takes `(tasks)`; `execute`
calls the matching `TaskService` method and returns
`{ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] }`.

| File | name | inputSchema | calls |
|------|------|-------------|-------|
| `CompleteTaskTool.mjs` | `complete_task` | `{ uuid: z.string() }` | `tasks.done(uuid)` |
| `StartTaskTool.mjs` | `start_task` | `{ uuid: z.string() }` | `tasks.start(uuid)` |
| `StopTaskTool.mjs` | `stop_task` | `{ uuid: z.string() }` | `tasks.stop(uuid)` |
| `AnnotateTaskTool.mjs` | `annotate_task` | `{ uuid: z.string(), note: z.string() }` | `tasks.annotate(uuid, note)` |
| `ListProjectsTool.mjs` | `list_projects` | `z.object({})` (no params) | `tasks.projects()` |

Note: tasks are referenced by **uuid** — a full UUID or a **leading** prefix,
never integer id (the repo's CLAUDE.md rule). Taskwarrior matches the *start* of
the UUID, so a last-4 **suffix does not resolve** — the current tool
`.describe(...)` text ("full or last 4 characters") is wrong and should be
corrected to say "full uuid or a leading prefix" when next touched.

## TODO — composition root `mcp/index.mjs`

Build a fresh `McpServer` per request (stateless Streamable HTTP avoids
request-id collisions). Sketch:

```js
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import express from 'express';
import { TaskService } from './services/TaskService.mjs';
import { ListTasksTool } from './tools/ListTasksTool.mjs';
import { AddTaskTool } from './tools/AddTaskTool.mjs';
// ...the five TODO tools

const SERVER_NAME = 'taskwarrior-mcp';
const SERVER_VERSION = '0.1.0';

function buildTools(tasks) {
  return [
    new ListTasksTool(tasks),
    new AddTaskTool(tasks),
    // new CompleteTaskTool(tasks), new StartTaskTool(tasks),
    // new StopTaskTool(tasks), new AnnotateTaskTool(tasks),
    // new ListProjectsTool(tasks),
  ];
}

function buildServer(tasks) {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  for (const tool of buildTools(tasks)) {
    server.tool(tool.name, tool.description, tool.inputSchema.shape, tool.execute.bind(tool));
  }
  return server;
}

export function registerMcp(app, { tasks = new TaskService() } = {}) {
  const json = express.json();
  app.post('/mcp', json, async (req, res) => {
    const server = buildServer(tasks);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => { transport.close(); server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error('MCP request error:', err);
      if (!res.headersSent) {
        res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
      }
    }
  });
  const notAllowed = (_req, res) =>
    res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
  app.get('/mcp', notAllowed);
  app.delete('/mcp', notAllowed);
}
```

`.bind(tool)` matters: the SDK calls the handler as a free function, so `execute`
would otherwise lose `this`.

## TODO — wire into `server.mjs`

Near the other `app.use(...)` lines (after `app.use('/assets', ...)`), add:

```js
import { registerMcp } from './mcp/index.mjs';
// ...
registerMcp(app);
```

`express.json()` is attached only to the `/mcp` route, so it won't affect the
existing `/` task-page render.

## TODO — dependencies

`package.json` currently has only `express` + `express-handlebars`. Add and install:

```
npm install --prefix html/server @modelcontextprotocol/sdk zod
```

Installed: `@modelcontextprotocol/sdk@1.29.0`, `zod@4.4.3`. The earlier
"Zod 3 only" note is stale — SDK 1.29 declares `zod: "^3.25 || ^4.0"`, so Zod 4
works and `tools/list` emits valid draft-07 JSON Schema for every tool.

## Verify

1. `npm run dev --prefix html/server` (or restart the launchd service —
   `launchctl kickstart -k gui/$(id -u)/com.galileo.current-tasks`).
2. The endpoint speaks JSON-RPC over HTTP, not plain GET. Quick init handshake:

```
curl -s http://localhost:1024/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"curl","version":"0"}}}'
```

   Expect a result naming `taskwarrior-mcp`. Then `tools/list` should return the
   seven tools, and `tools/call` with `{"name":"list_tasks","arguments":{}}`
   should return pending tasks.
3. Or point an MCP client at `http://localhost:1024/mcp` (Streamable HTTP).

## Decisions taken (were open questions)

- **Port:** kept on the existing app — `http://localhost:1024/mcp`. No separate
  process/port.
- **Stateless:** shipped the stateless build (fresh server + transport per POST,
  `sessionIdGenerator: undefined`). No session map.
- **Write tools:** kept full read-write (`add/done/start/stop/annotate`).
- **Auth:** still none — localhost loopback only. Add a token check in
  `registerMcp` before binding beyond loopback.

## Operational notes

- The launchd plist (`~/Library/LaunchAgents/com.galileo.current-tasks.plist`)
  runs node with `--watch-path=server.mjs --watch-path=views`. It does **not**
  watch `node_modules/` or `mcp/`, so editing the MCP tools or installing deps
  will **not** auto-reload — and editing `server.mjs` triggers a reload that
  crashes if deps aren't installed yet. After any change under `mcp/`, restart
  manually: `launchctl kickstart -k gui/$(id -u)/com.galileo.current-tasks`.
