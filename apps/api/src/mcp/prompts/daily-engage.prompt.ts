import { z } from 'zod';
import { IServerPrompt, PromptResult, userPrompt } from '../types/server-prompt';

/**
 * ENGAGE phase. "What should I do right now?" — reads the day's posture and
 * narrows ready next-actions by context, energy, and available time.
 */
export class DailyEngagePrompt implements IServerPrompt {
  name = 'daily_engage';

  description =
    'Plan what to do right now: read the day at a glance, then pick ready ' +
    'next-actions that fit my context, energy, and available time.';

  argsSchema = {
    context: z
      .string()
      .optional()
      .describe('Optional context to filter by, e.g. "@home", "@computer", "errands".'),
    minutes: z
      .string()
      .optional()
      .describe('Optional ceiling on minutes available right now.'),
    energy: z
      .string()
      .optional()
      .describe('Optional energy ceiling: low | medium | high.'),
  };

  build(args: Record<string, string>): PromptResult {
    const filters: string[] = [];
    if (args.context) filters.push(`\`context\`=${args.context}`);
    if (args.minutes) filters.push(`\`max_minutes\`=${args.minutes}`);
    if (args.energy) filters.push(`\`max_energy\`=${args.energy}`);
    const filterLine = filters.length
      ? `Pass ${filters.join(', ')} to \`get_ready\`.`
      : 'Ask me for my context, available time, or energy if it helps narrow things.';

    return userPrompt(`
You are helping me **engage** — choose the right next action for right now.

1. Call \`get_today\` for the day's posture: inbox count, overdue tasks, and what's
   ready in my default context.
2. Surface anything **overdue** first — these need a decision (do, reschedule,
   or drop) before I pick fresh work.
3. Call \`get_ready\` for candidate next-actions. ${filterLine}
4. Recommend 1–3 actions I can start now, briefly saying why each fits the moment.
   Remember: items missing energy/estimate satisfy any filter, so flag those as
   "uncertain fit" if you lean on them.
5. If the inbox count is non-zero, mention it and offer to run \`process_inbox\`.
6. As I finish things, call \`complete_task\` to mark them done.

Keep it tight — this is about momentum, not planning the whole day.
`.trim());
  }
}
