import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { SettingsService } from '../../settings/settings.service';

export class GetSettingsTool implements IServerTool {
  name = 'get_settings';

  description = `
Read all settings as a key/value map. Notable keys: default_context (powers
get_today / get_ready) and the weekly-review aging thresholds.

Parameters: none.

Returns:
  - An object of { key: value } strings (empty if nothing is set).
`.trim();

  inputSchema = z.object({});

  constructor(private readonly settings: SettingsService) {}

  async execute(): Promise<ToolResult> {
    return jsonResult(this.settings.getAll());
  }
}
