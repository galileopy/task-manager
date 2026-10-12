// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// A stand-in for the `glab` CLI: a shell script in a temp dir that answers
// `glab api <path>` from its stubs and fails for any other path, the way glab
// does for an MR it cannot read. Every call is appended to a log, so a spec can
// count how often the app reached GitLab.

import { mkdtemp, writeFile, readFile, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const quoteForShell = (text) => `'${text.replaceAll("'", "'\\''")}'`;

// The approvals endpoint glab is asked for, given the MR's web URL.
function buildApprovalsPath(mrUrl) {
  const [, project, iid] = mrUrl.match(/^https?:\/\/[^/]+\/(.+?)\/-\/merge_requests\/(\d+)$/);
  return `projects/${encodeURIComponent(project)}/merge_requests/${iid}/approvals`;
}

export async function createFakeGlab(responses = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'fake-glab-'));
  const bin = join(dir, 'glab');
  const log = join(dir, 'calls.log');
  const stubs = new Map(Object.entries(responses));

  const writeScript = async () => {
    const cases = [...stubs]
      .map(([path, body]) => `  ${quoteForShell(path)}) echo ${quoteForShell(JSON.stringify(body))} ;;`)
      .join('\n');
    await writeFile(bin, `#!/bin/sh
echo "$*" >> ${quoteForShell(log)}
case "$2" in
${cases}
  *) echo '404 Not Found' >&2; exit 1 ;;
esac
`);
    await chmod(bin, 0o755);
  };
  await writeScript();

  return {
    bin,
    async stubApprovals(mrUrl, { approvalsRequired, approvalsLeft }) {
      stubs.set(buildApprovalsPath(mrUrl), { approvals_required: approvalsRequired, approvals_left: approvalsLeft });
      await writeScript();
    },
    async countCalls() {
      const text = await readFile(log, 'utf8').catch(() => '');
      return text.split('\n').filter(Boolean).length;
    },
    destroy: () => rm(dir, { recursive: true, force: true }),
  };
}
