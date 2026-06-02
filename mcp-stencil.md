# MCP Server Stencil

A framework-agnostic blueprint for building an MCP server where each tool is a class, dependencies are injected, and the composition root assembles everything explicitly. Distilled from this repo. Use it as a starting point — adapt freely to whatever runtime/framework you embed it in.

Transport target: **HTTP** (Streamable HTTP, per the MCP spec). The implementer wires the actual transport; this stencil only constrains shape.

---

## Architecture in three layers

```
┌──────────────────────────────────────────────┐
│  Composition root  (server bootstrap)        │
│  - builds dependencies                       │
│  - instantiates tool classes                 │
│  - registers each tool on the MCP server     │
│  - mounts the HTTP transport                 │
└──────────────────────────────────────────────┘
              │ instantiates with deps
              ▼
┌──────────────────────────────────────────────┐
│  Tools (one class per tool)                  │
│  - declare name, description, input schema   │
│  - implement execute(input)                  │
│  - receive deps via constructor              │
└──────────────────────────────────────────────┘
              │ calls
              ▼
┌──────────────────────────────────────────────┐
│  Shared services / clients                   │
│  - HTTP clients, DB, caches, auth, loggers   │
│  - constructed once in the composition root  │
└──────────────────────────────────────────────┘
```

The rule of thumb: **a tool class never reaches outside itself for state or config**. Anything it needs arrives through its constructor.

---

## 1. The tool contract

Every tool implements one interface. This is the only abstraction the stencil mandates.

```ts
import { z } from "zod";

export interface IServerTool<TShape extends z.ZodRawShape = z.ZodRawShape> {
  /** Unique tool name exposed to the MCP client. */
  name: string;

  /** Human-readable description. Free text, but see "Description block" below. */
  description: string;

  /** Zod object schema describing input. The composition root passes `.shape` to the SDK. */
  inputSchema: z.ZodObject<TShape>;

  /** Tool body. Receives the parsed input. */
  execute(
    input: z.infer<z.ZodObject<TShape>>,
    extra: unknown
  ): Promise<{
    content: Array<{ type: "text"; text: string }>;
    isError?: boolean;
  }>;
}
```

That's the whole contract. Keep it minimal — anything more (lifecycle hooks, base classes, mixins) is over-design until a real second use case demands it.

---

## 2. Tools as classes

Each tool lives in its own file under `tools/`. The class:

- Declares `name`, `description`, `inputSchema` as plain properties (not static — the composition root reads them from an instance).
- Receives **all** external dependencies through its constructor.
- Implements `execute(input)` matching the schema.

### Example: a tool with one dependency

```ts
import { z } from "zod";
import { IServerTool } from "../types/IServerTool";

export class GetUserTool implements IServerTool {
  name = "get_user";

  description = `
Fetch a single user by id.

Parameters:
  - id: The user UUID.

Returns:
  - JSON object with the user record, or null if not found.
  `.trim();

  inputSchema = z.object({
    id: z.string().uuid().describe("The user UUID."),
  });

  constructor(private readonly users: UserService) {}

  async execute(input: z.infer<typeof this.inputSchema>) {
    const user = await this.users.findById(input.id);
    return {
      content: [{ type: "text" as const, text: JSON.stringify(user, null, 2) }],
    };
  }
}
```

### Example: a tool with multiple deps

```ts
export class SearchOrdersTool implements IServerTool {
  name = "search_orders";
  description = "Search orders by customer and date range.";

  inputSchema = z.object({
    customerId: z.string().describe("Customer id."),
    from: z.string().datetime().optional().describe("ISO-8601 start, inclusive."),
    to: z.string().datetime().optional().describe("ISO-8601 end, exclusive."),
    limit: z.number().int().positive().max(200).default(50),
  });

  constructor(
    private readonly orders: OrderRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: z.infer<typeof this.inputSchema>) {
    const to = input.to ?? this.clock.nowIso();
    const rows = await this.orders.search({ ...input, to });
    return {
      content: [{ type: "text" as const, text: JSON.stringify(rows, null, 2) }],
    };
  }
}
```

### Conventions

- **Description block.** Use a multi-line template literal with `Parameters:` / `Returns:` / optional `Note:` sections. The model uses this to decide when to call the tool — invest in it.
- **Zod `.describe()`.** Every field gets a one-line description. The MCP client surfaces these to the model as parameter docs.
- **Return shape.** Always wrap text payloads in `{ content: [{ type: "text", text: ... }] }`. For structured data, `JSON.stringify(value, null, 2)` is the convention.
- **Errors.** Throw for unexpected failures (the SDK turns them into protocol errors). Return `{ ..., isError: false }` for *expected* failure modes the model should reason about (e.g. "endpoint unreachable" in a health check).
- **No singletons, no module-level state.** If a tool needs config or a client, it arrives via the constructor.

---

## 3. Shared services and lazy state

Some state is shared across tools (a DB pool, an auth client, a cached schema). Build it in the composition root, then either:

- **Pass the service object** to each tool that needs it, or
- **Pass an accessor function** (`() => Promise<X>`) when the value is lazily fetched and cached.

The accessor pattern is useful when several tools share an expensive lookup whose first caller pays the cost:

```ts
let schemaCache: Schema | null = null;
async function getSchema(): Promise<Schema> {
  if (schemaCache) return schemaCache;
  schemaCache = await fetchSchema();
  return schemaCache;
}

// later:
new ListTablesTool(getSchema);
new DescribeTableTool(getSchema);
```

The tools never see the cache — they just call the accessor.

---

## 4. The composition root

One file. It does four things, in order:

1. Build dependencies (clients, services, accessors).
2. Instantiate every tool, passing the deps it needs.
3. Register each tool on the MCP server by iterating an array.
4. Mount the HTTP transport.

```ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { IServerTool } from "./types/IServerTool";
import { GetUserTool } from "./tools/GetUserTool";
import { SearchOrdersTool } from "./tools/SearchOrdersTool";
// ...

const SERVER_NAME = "my-mcp-server";
const SERVER_VERSION = "1.0.0";

async function main() {
  // 1. Dependencies
  const config = loadConfig();
  const logger = createLogger();
  const users = new UserService(config, logger);
  const orders = new OrderRepository(config, logger);
  const clock = new SystemClock();

  // 2. Tools
  const tools: IServerTool[] = [
    new GetUserTool(users),
    new SearchOrdersTool(orders, clock),
    // ...add tools here
  ];

  // 3. Register on the MCP server
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });

  for (const tool of tools) {
    server.tool(
      tool.name,
      tool.description,
      tool.inputSchema.shape,
      tool.execute.bind(tool), // see "Implementer's note" below
    );
  }

  // 4. HTTP transport (Streamable HTTP per MCP spec)
  await mountHttpTransport(server, { port: config.port });
  logger.info(`${SERVER_NAME} v${SERVER_VERSION} listening on :${config.port}`);
}

main().catch((err) => {
  console.error("fatal:", err);
  process.exit(1);
});
```

### Why the array

Because adding a tool then becomes mechanical: write the class, append one line to the array. The whole tool inventory is visible at the top of the file. Greppable, reviewable, no decorator magic.

### Implementer's note

The MCP SDK invokes the registered handler as a free function, so make sure `execute` keeps its `this` context. The stencil leaves the exact technique to you (bind, arrow method, factory, etc.) — pick whatever fits the host framework's conventions.

---

## 5. Resources (optional)

If the server also exposes MCP resources (read-only data the client can list/fetch), register them in the composition root the same way — but resources don't need the class abstraction unless one is non-trivial. A function literal is fine for a single resource. If a resource grows logic, promote it to a class with the same shape: a `name`, a `uri`, and a `read()` method.

Don't build a resource framework until you have two of them.

---

## 6. Layout

```
src/
  index.ts                 ← composition root (sections 1–4 above)
  types/
    IServerTool.ts         ← the interface
  tools/
    GetUserTool.ts
    SearchOrdersTool.ts
    ...
  services/                ← shared deps; one file per service
    UserService.ts
    OrderRepository.ts
```

One tool per file. One service per file. The composition root is the only place that knows about all of them.

---

## 7. Checklist for the implementer

When adding a new tool:

- [ ] New file under `tools/`, class implements `IServerTool`.
- [ ] `name` is snake_case and unique.
- [ ] `description` lists Parameters and Returns.
- [ ] Every `inputSchema` field has a `.describe(...)`.
- [ ] All deps arrive via the constructor — no imports of singletons, no `process.env` reads inside the class.
- [ ] `execute` returns `{ content: [{ type: "text", text: ... }] }`.
- [ ] One line appended to the `tools` array in the composition root.

When adding a new shared dependency:

- [ ] Built once in the composition root.
- [ ] Passed explicitly to the tools that need it.
- [ ] If lazy + cached, exposed as an accessor function rather than a mutable global.

---

## 8. What this stencil deliberately leaves out

- Transport plumbing details (HTTP framing, auth middleware, request lifecycle).
- DI container choice — the constructor-injection pattern works with any container or none.
- Logging and observability conventions.
- Tool discovery / decorators — explicit registration is the chosen trade-off.
- Testing strategy — but the shape (pure classes with injected deps) makes unit testing trivial: `new MyTool(fakeDep).execute(input)`.

These belong to the host project, not the stencil.