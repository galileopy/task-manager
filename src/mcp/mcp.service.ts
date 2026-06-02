import { Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { IServerTool } from './types/server-tool';
import { IServerPrompt } from './types/server-prompt';
import { TaskService } from '../task/task.service';
import { ProjectService } from '../project/project.service';
import { ContextService } from '../context/context.service';
import { ReviewService } from '../review/review.service';
import { SettingsService } from '../settings/settings.service';
import { EventService } from '../event/event.service';
import { CaptureTaskTool } from './tools/capture-task.tool';
import { ListTasksTool } from './tools/list-tasks.tool';
import { GetInboxTool } from './tools/get-inbox.tool';
import { ClarifyTaskTool } from './tools/clarify-task.tool';
import { UpdateTaskTool } from './tools/update-task.tool';
import { GetTaskTool } from './tools/get-task.tool';
import { CompleteTaskTool } from './tools/complete-task.tool';
import { DropTaskTool } from './tools/drop-task.tool';
import { GetReadyTool } from './tools/get-ready.tool';
import { GetTodayTool } from './tools/get-today.tool';
import { ListProjectsTool } from './tools/list-projects.tool';
import { CreateProjectTool } from './tools/create-project.tool';
import { UpdateProjectTool } from './tools/update-project.tool';
import { GetProjectTool } from './tools/get-project.tool';
import { ListContextsTool } from './tools/list-contexts.tool';
import { CreateContextTool } from './tools/create-context.tool';
import { UpdateContextTool } from './tools/update-context.tool';
import { GetSettingsTool } from './tools/get-settings.tool';
import { UpdateSettingsTool } from './tools/update-settings.tool';
import { ListEventsTool } from './tools/list-events.tool';
import { WeeklyReviewTool } from './tools/weekly-review.tool';
import { ProcessInboxPrompt } from './prompts/process-inbox.prompt';
import { DailyEngagePrompt } from './prompts/daily-engage.prompt';
import { WeeklyReviewPrompt } from './prompts/weekly-review.prompt';

const SERVER_NAME = 'task-manager';
const SERVER_VERSION = '1.0.0';

/**
 * Server-level instructions: the GTD loop in miniature, so a client knows when to
 * reach for which tool even before invoking a prompt. Item #1 of the workflow
 * exposure; the prompts below are item #2.
 */
const SERVER_INSTRUCTIONS = `
A GTD task manager. The workflow is a loop: capture → clarify → engage → review.

- Capture: drop any thought into the inbox with capture_task — title only, no triage.
- Clarify: turn inbox items into decisions with clarify_task (next/waiting/someday/
  done/dropped). The process_inbox prompt walks the whole inbox to zero.
- Engage: pick what to do now. get_today shows the day's posture; get_ready filters
  ready next-actions by context/energy/time; complete_task marks things done. The
  daily_engage prompt drives this.
- Review: the weekly_review tool aggregates stuck projects and aging items; the
  weekly_review prompt guides the full habit.

list_tasks, list_projects, and list_contexts are read-only lookups used throughout.
`.trim();

/**
 * Composition root (per the MCP stencil): build the tool inventory once with
 * dependencies injected, then hand out a fresh McpServer per request (the
 * stateless Streamable HTTP transport requires a fresh transport+server each
 * call). Adding a tool = write the class, append one line to the array.
 */
@Injectable()
export class McpService {
  private readonly tools: IServerTool[];
  private readonly prompts: IServerPrompt[];

  constructor(
    tasks: TaskService,
    projects: ProjectService,
    contexts: ContextService,
    review: ReviewService,
    settings: SettingsService,
    events: EventService,
  ) {
    this.tools = [
      new CaptureTaskTool(tasks),
      new ListTasksTool(tasks),
      new GetInboxTool(tasks),
      new ClarifyTaskTool(tasks),
      new UpdateTaskTool(tasks),
      new GetTaskTool(tasks),
      new CompleteTaskTool(tasks),
      new DropTaskTool(tasks),
      new GetReadyTool(tasks),
      new GetTodayTool(tasks),
      new ListProjectsTool(projects),
      new CreateProjectTool(projects),
      new UpdateProjectTool(projects),
      new GetProjectTool(projects),
      new ListContextsTool(contexts),
      new CreateContextTool(contexts),
      new UpdateContextTool(contexts),
      new GetSettingsTool(settings),
      new UpdateSettingsTool(settings),
      new ListEventsTool(events),
      new WeeklyReviewTool(review),
    ];
    this.prompts = [
      new ProcessInboxPrompt(),
      new DailyEngagePrompt(),
      new WeeklyReviewPrompt(),
    ];
  }

  buildServer(): McpServer {
    const server = new McpServer(
      { name: SERVER_NAME, version: SERVER_VERSION },
      { instructions: SERVER_INSTRUCTIONS },
    );
    for (const tool of this.tools) {
      server.registerTool(
        tool.name,
        { description: tool.description, inputSchema: tool.inputSchema.shape },
        (input: any, extra: unknown) => tool.execute(input, extra) as any,
      );
    }
    for (const prompt of this.prompts) {
      // No-args and arg'd prompts have different SDK callback shapes: with an
      // argsSchema the handler receives (args, extra); without one it receives
      // only (extra). Register the matching form so args never alias extra.
      if (prompt.argsSchema) {
        server.registerPrompt(
          prompt.name,
          { description: prompt.description, argsSchema: prompt.argsSchema as any },
          (args: any, extra: unknown) => prompt.build(args ?? {}, extra) as any,
        );
      } else {
        server.registerPrompt(
          prompt.name,
          { description: prompt.description },
          (extra: unknown) => prompt.build({}, extra) as any,
        );
      }
    }
    return server;
  }
}
