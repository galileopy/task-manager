// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
/**
 * The tool contract. JS has no interfaces, so this is a JSDoc typedef the
 * composition root and tools document themselves against. Every tool is a
 * class instance exposing exactly this shape.
 *
 * @typedef {Object} IServerTool
 * @property {string} name           Unique snake_case name exposed to the MCP client.
 * @property {string} description    Human-readable description (Parameters / Returns sections).
 * @property {import('zod').ZodObject<any>} inputSchema  Zod object schema; the root passes `.shape` to the SDK.
 * @property {(input: any, extra: unknown) => Promise<{ content: Array<{ type: 'text', text: string }>, isError?: boolean }>} execute
 */

export {};
