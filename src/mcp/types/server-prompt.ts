import { z } from 'zod';

export interface PromptMessage {
  role: 'user' | 'assistant';
  content: { type: 'text'; text: string };
}

export interface PromptResult {
  /** Shown to the user when they pick the prompt; defaults to the prompt's description. */
  description?: string;
  messages: PromptMessage[];
}

/**
 * The prompt counterpart to IServerTool. A prompt is a reusable, named hint that
 * steers the client into one phase of the GTD loop (capture → clarify → engage →
 * review). Like tools, prompts are plain classes whose deps arrive via the
 * constructor; the composition root reads these properties off an instance.
 *
 * Note: MCP prompt arguments are string-valued by protocol, so `argsSchema`
 * fields should be `z.string()` (optional or not). Omit `argsSchema` entirely for
 * a no-argument prompt.
 */
export interface IServerPrompt {
  /** Unique, snake_case prompt name exposed to the MCP client. */
  name: string;
  /** Human-readable description; surfaced to the user in the prompt picker. */
  description: string;
  /** Optional zod raw shape for prompt arguments (string-valued per MCP). */
  argsSchema?: z.ZodRawShape;
  /** Build the prompt messages from the (string) arguments. */
  build(args: Record<string, string>, extra?: unknown): PromptResult | Promise<PromptResult>;
}

/** Wrap a single user-role text message as a PromptResult. */
export function userPrompt(text: string, description?: string): PromptResult {
  return {
    description,
    messages: [{ role: 'user', content: { type: 'text', text: text.trim() } }],
  };
}
