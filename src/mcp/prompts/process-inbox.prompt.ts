import { z } from 'zod';
import { IServerPrompt, PromptResult, userPrompt } from '../types/server-prompt';

/**
 * CLARIFY phase. Walks the inbox toward zero, one item at a time, deciding what
 * each thing is and where it belongs — never doing the work, only deciding.
 */
export class ProcessInboxPrompt implements IServerPrompt {
  name = 'process_inbox';

  description =
    'Work the GTD inbox to zero: clarify each captured item into a next action, ' +
    'waiting, someday, done, or dropped.';

  argsSchema = {
    limit: z
      .string()
      .optional()
      .describe('Optional cap on how many inbox items to clarify this pass.'),
  };

  build(args: Record<string, string>): PromptResult {
    const limit = args.limit ? `Stop after clarifying ${args.limit} item(s). ` : '';
    return userPrompt(`
You are helping me run the GTD **clarify** step. Process my inbox toward zero.

1. Call \`get_inbox\` to pull unclarified items (oldest first).
2. For each item, in order, decide and act — do not do the actual work, only decide:
   - Is it actionable?
     - **No** → clarify it as \`someday\` (incubate) or \`dropped\` (trash/reference).
     - **Yes** → what is the very next physical action?
   - Will it take under ~2 minutes? Say so; I may just do it, then mark it \`done\`.
   - Multi-step? Note that it likely belongs to a project (use \`list_projects\` to
     find or suggest one) and attach via \`project_id\` while clarifying.
   - Delegated or blocked on someone/something → clarify as \`waiting\` with \`waiting_on\`.
3. Call \`clarify_task\` once per item with: \`status\` plus any of \`context\`,
   \`energy\`, \`time_estimate_minutes\`, \`due_at\`, \`notes\`. Set \`context\` and
   \`energy\` whenever you can — they power \`get_ready\` later.
4. ${limit}When the inbox is empty (or the limit is hit), call \`get_inbox\` once
   more to confirm and give me a short summary: count cleared and where things went.

Ask me a brief question only when an item is genuinely ambiguous; otherwise make
a sensible call and tell me what you chose.
`.trim());
  }
}
