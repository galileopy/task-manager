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
    const text = result.content?.find((c) => c.type === 'text')?.text ?? 'null';
    return JSON.parse(text);
  }

  listTasks(args) {
    return this.#call('list_tasks', args);
  }
  addTask(args) {
    return this.#call('add_task', args);
  }
  modifyTask(args) {
    return this.#call('modify_task', args);
  }
  completeTask(uuid) {
    return this.#call('complete_task', { uuid });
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
  deleteTask(uuid) {
    return this.#call('delete_task', { uuid });
  }
  listProjects() {
    return this.#call('list_projects', {});
  }
  gtdCapture(description) {
    return this.#call('gtd_capture', { description });
  }
  gtdClarify(args) {
    return this.#call('gtd_clarify', args);
  }
  gtdTickle(uuid, date) {
    return this.#call('gtd_tickle', { uuid, date });
  }

  close() {
    return this.#client.close();
  }
}
