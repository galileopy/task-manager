#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Standalone stdio entrypoint — what `claude mcp add` spawns.
// Reuses the same buildServer wiring as the HTTP surface; only the
// transport differs (stdio here, Streamable HTTP in server.mjs).
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { buildServer } from './server.mjs';
import { TaskService } from './services/TaskService.mjs';

const server = buildServer(new TaskService());
await server.connect(new StdioServerTransport());
