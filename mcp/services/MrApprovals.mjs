// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

// A GitLab MR URL as a ticket's annotation carries it.
const MR_URL = /https?:\/\/([^/\s]+)\/(\S+?)\/-\/merge_requests\/(\d+)/g;
const DEFAULT_HOST = 'gitlab.com';
// A board refresh re-reads every MR; within this window it reuses the answer.
const CACHE_TTL_MS = 60_000;
const GLAB_TIMEOUT_MS = 10_000;

/** The latest GitLab MR URL in a task's annotations, or null. */
export function findLatestMrUrl(task) {
  const urls = (task.annotations || []).flatMap((a) => [...a.description.matchAll(MR_URL)].map((m) => m[0]));
  return urls.at(-1) ?? null;
}

/**
 * Approvals left on GitLab MRs, read through the user's own `glab` (already
 * authenticated, so the app holds no token). GitLab is optional: a missing
 * glab, an MR it cannot read or a slow answer all come back as null, never
 * as an error, and are cached like an answer so a dead glab is not re-spawned
 * on every refresh.
 */
export class MrApprovals {
  #cache = new Map();

  constructor({ glabBin = 'glab', now = Date.now } = {}) {
    this.glabBin = glabBin;
    this.now = now;
  }

  /** `{ approvalsRequired, approvalsLeft }` for the MR at `url`, or null. */
  async loadApprovals(url) {
    const cached = this.#cache.get(url);
    if (cached && this.now() - cached.at < CACHE_TTL_MS) return cached.value;
    const value = this.#read(url);
    this.#cache.set(url, { at: this.now(), value });
    return value;
  }

  async #read(url) {
    const args = buildApprovalsArgs(url);
    if (!args) return null;
    try {
      const { stdout } = await execFileAsync(this.glabBin, args, { encoding: 'utf8', timeout: GLAB_TIMEOUT_MS });
      return parseApprovals(stdout);
    } catch {
      return null;
    }
  }
}

function buildApprovalsArgs(url) {
  const [match] = url.matchAll(MR_URL);
  if (!match) return null;
  const [, host, path, iid] = match;
  const args = ['api', `projects/${encodeURIComponent(path)}/merge_requests/${iid}/approvals`];
  if (host !== DEFAULT_HOST) args.push('--hostname', host);
  return args;
}

function parseApprovals(stdout) {
  const body = JSON.parse(stdout);
  return { approvalsRequired: body.approvals_required, approvalsLeft: body.approvals_left };
}
