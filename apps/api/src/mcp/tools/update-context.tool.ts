import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { ContextService } from '../../context/context.service';

export class UpdateContextTool implements IServerTool {
  name = 'update_context';

  description = `
Update a context: rename, reorder, or archive/unarchive it. Only the fields you
pass are changed. Archiving is how a context is retired (it stays for history but
drops out of the active list).

Parameters:
  - id: The context id (required).
  - label: Optional new label (unique among active contexts).
  - sort_order: Optional integer ordering.
  - archived: Optional — true archives, false unarchives.

Returns:
  - The updated context.
`.trim();

  inputSchema = z.object({
    id: z.string().describe('The context id (required).'),
    label: z.string().optional().describe('Optional new label.'),
    sort_order: z.number().int().optional().describe('Optional integer ordering.'),
    archived: z.boolean().optional().describe('true archives, false unarchives.'),
  });

  constructor(private readonly contexts: ContextService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    const { id, ...dto } = input;
    return jsonResult(this.contexts.update(id, dto as any));
  }
}
