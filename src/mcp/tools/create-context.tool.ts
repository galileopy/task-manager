import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { ContextService } from '../../context/context.service';

export class CreateContextTool implements IServerTool {
  name = 'create_context';

  description = `
Create a context — a GTD location/tool label (e.g. @laptop, @calls, @errands) that
next-actions are filtered by in get_ready.

Parameters:
  - label: The context label (required, non-empty, unique among active contexts).
  - sort_order: Optional integer ordering; defaults to the end of the list.

Returns:
  - The created context. Conflicts if the label already exists.
`.trim();

  inputSchema = z.object({
    label: z.string().min(1).describe('The context label (required, non-empty).'),
    sort_order: z.number().int().optional().describe('Optional integer ordering (defaults to end).'),
  });

  constructor(private readonly contexts: ContextService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    return jsonResult(this.contexts.create(input as any));
  }
}
