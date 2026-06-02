import { IServerPrompt, PromptResult, userPrompt } from '../types/server-prompt';

/**
 * REFLECT phase. The weekly review: get current, get clear, get creative —
 * driven by the aggregated report that surfaces what the eyes miss.
 */
export class WeeklyReviewPrompt implements IServerPrompt {
  name = 'weekly_review';

  description =
    'Run the GTD weekly review: surface stuck projects, aging items, and overdue ' +
    'work, then get the system trustworthy again.';

  build(): PromptResult {
    return userPrompt(`
You are guiding me through the GTD **weekly review** — the habit that keeps the
system trustworthy. Work through it with me, don't just dump data.

1. Call \`weekly_review\` for the aggregated report (inbox count, stuck projects,
   aging inbox/waiting/someday, overdue projects, and the thresholds used).
2. **Get clear** — if \`inbox_count\` > 0, offer to run \`process_inbox\` now;
   an empty inbox is the point of the review.
3. **Get current**, walking the report:
   - \`stuck_projects\`: projects with no ready next action — propose one for each,
     or mark the project complete/dropped.
   - \`aging_waiting\`: nudge me to follow up; suggest re-clarifying or completing.
   - \`projects_overdue\`: decide do / reschedule / drop.
   - \`aging_inbox\`: these slipped past clarify — prioritize them in this pass.
4. **Get creative** — review \`aging_someday\` and ask whether any should become
   active \`next\` actions this week.
5. Close with a short summary: what you changed and what still needs my decision.

Use \`list_tasks\`, \`list_projects\`, \`clarify_task\`, and \`complete_task\` as
needed to act on what the report surfaces.
`.trim());
  }
}
