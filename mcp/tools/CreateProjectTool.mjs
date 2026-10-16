// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class CreateProjectTool {
  name = 'create_project';

  description = `
Start a new project, optionally with its first next action, so it does not start out stuck.

A project exists in the store through its tasks, so without a next action this only checks the name is free. Its outcome, status and review cadence are the app's project metadata, set on the New project page (POST /api/v1/projects).

Parameters:
  - project: The project name: letters, digits, "_" and "-", with "." between a parent and its subproject (e.g. tasks-app.packaging). Refused when a live or archived project already holds it.
  - nextAction: Optional title of the first next action, filed in the project tagged next.

Returns:
  - JSON object { project, nextAction }: the name as filed, and the created task (null when none was given).
  `.trim();

  inputSchema = z.object({
    project: z.string().min(1).describe('New project name; "." files it under a parent.'),
    nextAction: z.string().optional().describe('Title of the first next action, tagged next.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ project, nextAction }) {
    return present(await this.tasks.createProject(project, { nextAction }));
  }
}
