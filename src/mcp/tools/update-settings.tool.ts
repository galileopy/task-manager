import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { SettingsService } from '../../settings/settings.service';

export class UpdateSettingsTool implements IServerTool {
  name = 'update_settings';

  description = `
Upsert settings. Pass a map of the keys you want to set; others are left untouched.
Common key: default_context (the context get_today / get_ready fall back to).

Parameters:
  - settings: An object of { key: value } string pairs to set.

Returns:
  - The full settings map after the update.
`.trim();

  inputSchema = z.object({
    settings: z.record(z.string(), z.string())
      .describe('Map of { key: value } string pairs to set.'),
  });

  constructor(private readonly settings: SettingsService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    return jsonResult(this.settings.update(input.settings));
  }
}
