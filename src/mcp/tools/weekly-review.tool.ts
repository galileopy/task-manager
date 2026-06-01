import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { ReviewService } from '../../review/review.service';

export class WeeklyReviewTool implements IServerTool {
  name = 'weekly_review';

  description = `
Aggregated weekly-review report: surfaces what the eyes miss.

Parameters: none.

Returns:
  - { inbox_count, stuck_projects, aging_inbox, aging_waiting, aging_someday,
    projects_overdue, thresholds }.
`.trim();

  inputSchema = z.object({});

  constructor(private readonly review: ReviewService) {}

  async execute(): Promise<ToolResult> {
    return jsonResult(this.review.weekly());
  }
}
