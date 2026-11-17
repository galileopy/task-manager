// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Request primitives over the MCP surface — an SDK Client speaking the real
// Streamable-HTTP transport at ${baseUrl}/mcp (the same buildServer wiring the
// stdio bin.mjs uses; only the transport differs). One method per tool, each
// firing a single tools/call and returning the tool's parsed JSON payload.

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export class TestMcpClient {
  #client;
  #transport;

  static async connect(baseUrl) {
    const self = new TestMcpClient();
    self.#client = new Client({ name: 'service-test', version: '0.0.0' });
    self.#transport = new StreamableHTTPClientTransport(new URL(baseUrl + '/mcp'));
    await self.#client.connect(self.#transport);
    return self;
  }

  // Every tool returns { content: [{ type: 'text', text: <JSON> }] }; unwrap the
  // first text block and parse it, so specs assert on plain objects/arrays.
  async #call(name, args = {}) {
    const result = await this.#client.callTool({ name, arguments: args });
    return JSON.parse(this.#textBlock(result) ?? 'null');
  }

  // A tool that throws comes back as a normal result carrying `isError: true`
  // and the message as text — callTool only throws on protocol errors. Specs
  // asserting "this must be rejected, not silently ignored" need to see that
  // flag, so return it raw instead of JSON.parsing the payload. Kept private:
  // each operation gets its own named primitive below, so no spec reaches for a
  // stringly-typed tool name.
  async #callExpectingError(name, args = {}) {
    const result = await this.#client.callTool({ name, arguments: args });
    return { isError: result.isError === true, text: this.#textBlock(result) ?? '' };
  }

  #textBlock(result) {
    return result.content?.find((c) => c.type === 'text')?.text;
  }

  // tools/list — the advertised surface itself (name + inputSchema per tool),
  // for specs that assert on the contract clients see rather than on a result.
  async listToolSchemas() {
    const { tools } = await this.#client.listTools();
    return tools;
  }

  // The `instructions` string the server sent at initialize — the prose a client
  // puts in front of the model before any tools/list, so it is part of the
  // contract clients see.
  serverInstructions() {
    return this.#client.getInstructions() ?? '';
  }

  listTasks(args) {
    return this.#call('list_tasks', args);
  }
  getTask(args) {
    return this.#call('get_task', args);
  }
  listTasksExpectingError(args) {
    return this.#callExpectingError('list_tasks', args);
  }
  addTask(args) {
    return this.#call('add_task', args);
  }
  addTaskExpectingError(args) {
    return this.#callExpectingError('add_task', args);
  }
  modifyTask(args) {
    return this.#call('modify_task', args);
  }
  // Same call, for the cases where the tool is expected to reject: returns
  // { isError, text } instead of the parsed task.
  modifyTaskExpectingError(args) {
    return this.#callExpectingError('modify_task', args);
  }
  previewBulkModify(args) {
    return this.#call('preview_bulk_modify', args);
  }
  bulkModifyTasks(args) {
    return this.#call('bulk_modify_tasks', args);
  }
  bulkModifyTasksExpectingError(args) {
    return this.#callExpectingError('bulk_modify_tasks', args);
  }
  completeTask(uuid) {
    return this.#call('complete_task', { uuid });
  }
  // Same call, for the cases where the store cannot reach `completed`.
  completeTaskExpectingError(uuid) {
    return this.#callExpectingError('complete_task', { uuid });
  }
  reopenTask(args) {
    return this.#call('reopen_task', args);
  }
  reopenTaskExpectingError(args) {
    return this.#callExpectingError('reopen_task', args);
  }
  startTask(uuid) {
    return this.#call('start_task', { uuid });
  }
  stopTask(uuid) {
    return this.#call('stop_task', { uuid });
  }
  annotateTask(uuid, note) {
    return this.#call('annotate_task', { uuid, note });
  }
  denotateTask(args) {
    return this.#call('denotate_task', args);
  }
  denotateTaskExpectingError(args) {
    return this.#callExpectingError('denotate_task', args);
  }
  deleteTask(uuid) {
    return this.#call('delete_task', { uuid });
  }
  listInbox(args) {
    return this.#call('list_inbox', args);
  }
  // The project reference cards — MCP twin of GET /api/v1/tasks/reference.
  listReference(args = {}) {
    return this.#call('list_reference', args);
  }
  // A card's child tasks — MCP twin of GET /api/v1/tasks/:id/children.
  listChildren(args) {
    return this.#call('list_children', args);
  }
  listChildrenExpectingError(args) {
    return this.#callExpectingError('list_children', args);
  }
  // The deferred (asleep) set — MCP twin of GET /api/v1/tasks/tickler.
  listTickler(args = {}) {
    return this.#call('list_tickler', args);
  }
  listProjects(args = {}) {
    return this.#call('list_projects', args);
  }
  archiveProject(args) {
    return this.#call('archive_project', args);
  }
  restoreProject(args) {
    return this.#call('restore_project', args);
  }
  createProject(args) {
    return this.#call('create_project', args);
  }
  createProjectExpectingError(args) {
    return this.#callExpectingError('create_project', args);
  }
  renameProject(args) {
    return this.#call('rename_project', args);
  }
  renameProjectExpectingError(args) {
    return this.#callExpectingError('rename_project', args);
  }
  // The ordered flow stages — MCP twin of GET /api/v1/flow/stages.
  listFlowStages() {
    return this.#call('list_flow_stages', {});
  }
  // Set a task's flow stage and the bucket it implies — MCP twin of
  // POST /api/v1/tasks/:id/flowstage.
  setFlowstage(args) {
    return this.#call('set_flowstage', args);
  }
  setFlowstageExpectingError(args) {
    return this.#callExpectingError('set_flowstage', args);
  }
  // The staged tasks grouped by stage — MCP twin of GET /api/v1/flow/tasks.
  listFlowTasks(args = {}) {
    return this.#call('list_flow_tasks', args);
  }
  listFlowTasksExpectingError(args) {
    return this.#callExpectingError('list_flow_tasks', args);
  }
  // MCP twin of GET /api/v1/flow/progress.
  getFlowProgress(args) {
    return this.#call('get_flow_progress', args);
  }
  getFlowProgressExpectingError(args) {
    return this.#callExpectingError('get_flow_progress', args);
  }
  // Mark a flow task blocked on someone — MCP twin of
  // POST /api/v1/tasks/:id/flowstage/block.
  blockFlowTask(args) {
    return this.#call('block_flow_task', args);
  }
  blockFlowTaskExpectingError(args) {
    return this.#callExpectingError('block_flow_task', args);
  }
  // Clear a flow task's blocker — MCP twin of
  // POST /api/v1/tasks/:id/flowstage/unblock.
  unblockFlowTask(args) {
    return this.#call('unblock_flow_task', args);
  }
  unblockFlowTaskExpectingError(args) {
    return this.#callExpectingError('unblock_flow_task', args);
  }
  // The work-order move — MCP twin of POST /api/v1/tasks/:id/move.
  moveTask(args) {
    return this.#call('move_task', args);
  }
  moveTaskExpectingError(args) {
    return this.#callExpectingError('move_task', args);
  }
  storeContract() {
    return this.#call('store_contract', {});
  }
  capture(description) {
    return this.#call('capture_task', { description });
  }
  clarify(args) {
    return this.#call('clarify_task', args);
  }
  // Same call, for the cases where the tool is expected to reject.
  clarifyExpectingError(args) {
    return this.#callExpectingError('clarify_task', args);
  }
  // Defer an EXISTING task into the tickler.
  setTickler(uuid, date, refile = {}) {
    return this.#call('set_tickler', { uuid, date, ...refile });
  }
  setTicklerExpectingError(uuid, date, refile = {}) {
    return this.#callExpectingError('set_tickler', { uuid, date, ...refile });
  }
  // Create a NEW task straight into the tickler.
  addTickler(description, date) {
    return this.#call('add_tickler', { description, date });
  }
  addTicklerExpectingError(description, date) {
    return this.#callExpectingError('add_tickler', { description, date });
  }

  close() {
    return this.#client.close();
  }
}
