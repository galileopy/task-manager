import { z } from 'zod';

export interface ToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

/**
 * The one abstraction the MCP stencil mandates: every tool declares a name, a
 * description, a zod input schema, and an execute() body. All external
 * dependencies arrive through the tool's constructor — never module state.
 */
export interface IServerTool {
  /** Unique, snake_case tool name exposed to the MCP client. */
  name: string;
  /** Human-readable description; lists Parameters / Returns. */
  description: string;
  /** Zod object schema describing input. The composition root passes `.shape` to the SDK. */
  inputSchema: z.ZodObject<any>;
  /** Tool body. Receives the parsed input. */
  execute(input: any, extra?: unknown): Promise<ToolResult>;
}

/** Wrap a value as the conventional MCP text payload (pretty-printed JSON). */
export function jsonResult(value: unknown): ToolResult {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] };
}
