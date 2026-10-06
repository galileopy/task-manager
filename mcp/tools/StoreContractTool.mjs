// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class StoreContractTool {
  name = 'store_contract';

  description = `
Report the state of the .taskrc contract in the Taskwarrior store these tools operate on — the configuration this app owns and depends on (the GTD UDAs, and the urgency coefficients that rank the buckets).

Use it when a write fails on an unknown attribute, or when a limited/ranked listing comes back in an order that ignores the GTD buckets: both mean the store is missing part of the contract. The fix is \`pnpm run setup\` in the tasks workspace.

Parameters: none.

Returns a JSON object:
  - satisfied: true when the store sets every contract key, each to the contract's value.
  - missing: contract keys the store does not set (empty when satisfied).
  - mismatched: contract keys the store sets to another value — e.g. an older contract's UDA values (empty when satisfied).
  - source: who configured it — "app" (our marker block), "gtd-plugin", "external" (unrecognised), or "none".
  - installedVersion: the contract version written into the store, or null when the block carries no version (the plugin's block and hand-rolled config do not).
  - expectedVersion: the contract version this build expects.
  - keys: every key the contract covers.
  `.trim();

  inputSchema = z.object({});

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute() {
    const status = await this.tasks.contractStatus();
    return present(status);
  }
}
