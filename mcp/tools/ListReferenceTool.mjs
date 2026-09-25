// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ListReferenceTool {
  name = 'list_reference';

  description = `
List the reference cards — pending tasks tagged "reference".

A reference card is a project's reference material, not work to do: its
annotations hold the project's links, paths and resume commands, and the
project's action tasks point at it through gtdparent. Cards stay off the inbox
and every list of work. This is the same reading as the REST /tasks/reference
route and the dashboard's reference bucket.

Returns:
  - JSON array of task objects (uuid, description, project, tags, annotations, urgency).
  `.trim();

  inputSchema = z.object({});

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute() {
    const rows = await this.tasks.reference();
    return present(stripId(rows));
  }
}
