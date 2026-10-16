// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import express from 'express';
import { TaskService } from './services/TaskService.mjs';
import { ListTasksTool } from './tools/ListTasksTool.mjs';
import { GetTaskTool } from './tools/GetTaskTool.mjs';
import { ListInboxTool } from './tools/ListInboxTool.mjs';
import { ListTicklerTool } from './tools/ListTicklerTool.mjs';
import { ListReferenceTool } from './tools/ListReferenceTool.mjs';
import { ListChildrenTool } from './tools/ListChildrenTool.mjs';
import { AddTaskTool } from './tools/AddTaskTool.mjs';
import { CompleteTaskTool } from './tools/CompleteTaskTool.mjs';
import { StartTaskTool } from './tools/StartTaskTool.mjs';
import { StopTaskTool } from './tools/StopTaskTool.mjs';
import { ReopenTaskTool } from './tools/ReopenTaskTool.mjs';
import { AnnotateTaskTool } from './tools/AnnotateTaskTool.mjs';
import { DenotateTaskTool } from './tools/DenotateTaskTool.mjs';
import { ModifyTaskTool } from './tools/ModifyTaskTool.mjs';
import { PreviewBulkModifyTool } from './tools/PreviewBulkModifyTool.mjs';
import { BulkModifyTasksTool } from './tools/BulkModifyTasksTool.mjs';
import { DeleteTaskTool } from './tools/DeleteTaskTool.mjs';
import { ListProjectsTool } from './tools/ListProjectsTool.mjs';
import { ArchiveProjectTool } from './tools/ArchiveProjectTool.mjs';
import { RestoreProjectTool } from './tools/RestoreProjectTool.mjs';
import { CreateProjectTool } from './tools/CreateProjectTool.mjs';
import { RenameProjectTool } from './tools/RenameProjectTool.mjs';
import { CaptureTaskTool } from './tools/CaptureTaskTool.mjs';
import { ClarifyTaskTool } from './tools/ClarifyTaskTool.mjs';
import { TickleTaskTool } from './tools/TickleTaskTool.mjs';
import { AddTicklerTool } from './tools/AddTicklerTool.mjs';
import { StoreContractTool } from './tools/StoreContractTool.mjs';
import { ListFlowStagesTool } from './tools/ListFlowStagesTool.mjs';
import { MoveTaskTool } from './tools/MoveTaskTool.mjs';
import { SetFlowStageTool } from './tools/SetFlowStageTool.mjs';
import { ListFlowTasksTool } from './tools/ListFlowTasksTool.mjs';
import { GetFlowProgressTool } from './tools/GetFlowProgressTool.mjs';
import { BlockFlowTaskTool } from './tools/BlockFlowTaskTool.mjs';
import { UnblockFlowTaskTool } from './tools/UnblockFlowTaskTool.mjs';
import { SERVER_INSTRUCTIONS } from './instructions.mjs';

const SERVER_NAME = 'taskwarrior-mcp';
const SERVER_VERSION = '0.1.0';

function buildTools(tasks) {
  return [
    new ListTasksTool(tasks),
    new GetTaskTool(tasks),
    new ListInboxTool(tasks),
    new ListTicklerTool(tasks),
    new ListReferenceTool(tasks),
    new ListChildrenTool(tasks),
    new AddTaskTool(tasks),
    new CompleteTaskTool(tasks),
    new StartTaskTool(tasks),
    new StopTaskTool(tasks),
    new ReopenTaskTool(tasks),
    new AnnotateTaskTool(tasks),
    new DenotateTaskTool(tasks),
    new ModifyTaskTool(tasks),
    new PreviewBulkModifyTool(tasks),
    new BulkModifyTasksTool(tasks),
    new DeleteTaskTool(tasks),
    new ListProjectsTool(tasks),
    new ArchiveProjectTool(tasks),
    new RestoreProjectTool(tasks),
    new CreateProjectTool(tasks),
    new RenameProjectTool(tasks),
    new CaptureTaskTool(tasks),
    new ClarifyTaskTool(tasks),
    new TickleTaskTool(tasks),
    new AddTicklerTool(tasks),
    new StoreContractTool(tasks),
    new ListFlowStagesTool(tasks),
    new MoveTaskTool(tasks),
    new SetFlowStageTool(tasks),
    new ListFlowTasksTool(tasks),
    new GetFlowProgressTool(tasks),
    new BlockFlowTaskTool(tasks),
    new UnblockFlowTaskTool(tasks),
  ];
}

export function buildServer(tasks) {
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { instructions: SERVER_INSTRUCTIONS },
  );
  for (const tool of buildTools(tasks)) {
    // `registerTool` with the schema OBJECT, not `tool(..., inputSchema.shape, ...)`.
    // From a raw shape the SDK builds its own Zod object, which strips unknown
    // keys — so a misspelled argument was deleted before execute() ever saw it
    // and the caller got a success for a write that never happened. No guard
    // inside a tool can catch that; the key is already gone. Passing the object
    // keeps `.strict()`, so an unknown key fails validation and the error names
    // it, and the advertised JSON Schema carries additionalProperties:false so a
    // client sees the constraint instead of discovering it by losing an argument.
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.inputSchema.strict() },
      tool.execute.bind(tool),
    );
  }
  return server;
}

export function registerMcp(app, { tasks = new TaskService() } = {}) {
  const json = express.json();

  // Stateless Streamable HTTP: a fresh server + transport per request avoids
  // request-id collisions across concurrent clients. Fine for local single-user.
  app.post('/mcp', json, async (req, res) => {
    const server = buildServer(tasks);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      transport.close();
      server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error('MCP request error:', err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal server error' },
          id: null,
        });
      }
    }
  });

  const notAllowed = (_req, res) =>
    res.status(405).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed.' },
      id: null,
    });
  app.get('/mcp', notAllowed);
  app.delete('/mcp', notAllowed);
}
