import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { ContextService } from '../../context/context.service';

export class ListContextsTool implements IServerTool {
  name = 'list_contexts';

  description = `
List contexts (e.g. @laptop, @calls), ordered by sort order.

Parameters:
  - include_archived: When true, also include archived contexts (default false).

Returns:
  - Array of contexts.
`.trim();

  inputSchema = z.object({
    include_archived: z.boolean().optional().describe('Include archived contexts (default false).'),
  });

  constructor(private readonly contexts: ContextService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    return jsonResult(input.include_archived ? this.contexts.findAll(true) : this.contexts.findActive());
  }
}
