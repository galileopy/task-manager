import { Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { IServerTool } from './types/server-tool';
import { TaskService } from '../task/task.service';
import { ProjectService } from '../project/project.service';
import { ContextService } from '../context/context.service';
import { ReviewService } from '../review/review.service';
import { CaptureTaskTool } from './tools/capture-task.tool';
import { ListTasksTool } from './tools/list-tasks.tool';
import { GetInboxTool } from './tools/get-inbox.tool';
import { ClarifyTaskTool } from './tools/clarify-task.tool';
import { CompleteTaskTool } from './tools/complete-task.tool';
import { GetReadyTool } from './tools/get-ready.tool';
import { GetTodayTool } from './tools/get-today.tool';
import { ListProjectsTool } from './tools/list-projects.tool';
import { ListContextsTool } from './tools/list-contexts.tool';
import { WeeklyReviewTool } from './tools/weekly-review.tool';

const SERVER_NAME = 'task-manager';
const SERVER_VERSION = '1.0.0';

/**
 * Composition root (per the MCP stencil): build the tool inventory once with
 * dependencies injected, then hand out a fresh McpServer per request (the
 * stateless Streamable HTTP transport requires a fresh transport+server each
 * call). Adding a tool = write the class, append one line to the array.
 */
@Injectable()
export class McpService {
  private readonly tools: IServerTool[];

  constructor(
    tasks: TaskService,
    projects: ProjectService,
    contexts: ContextService,
    review: ReviewService,
  ) {
    this.tools = [
      new CaptureTaskTool(tasks),
      new ListTasksTool(tasks),
      new GetInboxTool(tasks),
      new ClarifyTaskTool(tasks),
      new CompleteTaskTool(tasks),
      new GetReadyTool(tasks),
      new GetTodayTool(tasks),
      new ListProjectsTool(projects),
      new ListContextsTool(contexts),
      new WeeklyReviewTool(review),
    ];
  }

  buildServer(): McpServer {
    const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
    for (const tool of this.tools) {
      server.registerTool(
        tool.name,
        { description: tool.description, inputSchema: tool.inputSchema.shape },
        (input: any, extra: unknown) => tool.execute(input, extra) as any,
      );
    }
    return server;
  }
}
