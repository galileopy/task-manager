// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Fails if any committed frontend artifact does not match a fresh build of its source.
// The artifacts (`<page>-elm.js`, app.css) are committed, and nothing else notices when a
// contributor edits src/*.elm or tailwind.src.css and forgets to rebuild — the page just
// ships stale. Rebuilding and byte-comparing is the only check that cannot false-negative:
// the pinned elm (0.19.2-0) and the pinned Tailwind CLI both emit byte-identical output for
// identical input, and the whole rebuild costs a few seconds off elm-stuff's cache.
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { appDir, buildCss, compileElm, pages } from './build.mjs'

async function differs(a, b) {
  const [left, right] = await Promise.all([readFile(a), readFile(b)])
  return !left.equals(right)
}

async function staleArtifacts(scratch) {
  const stale = []
  // Sequential: the elm compiles share one elm-stuff cache.
  for (const { module, artifact } of await pages()) {
    await compileElm({ module, output: join(scratch, artifact) })
    if (await differs(join(scratch, artifact), join(appDir, artifact))) stale.push(artifact)
  }
  await buildCss({ output: join(scratch, 'app.css') })
  if (await differs(join(scratch, 'app.css'), join(appDir, 'app.css'))) stale.push('app.css')
  return stale
}

async function main() {
  const scratch = await mkdtemp(join(tmpdir(), 'task-manager-artifacts-'))
  try {
    const stale = await staleArtifacts(scratch)
    if (stale.length === 0) {
      console.log('frontend artifacts are up to date')
      return
    }
    console.error(`stale committed artifacts:\n${stale.map((f) => `  app/${f}`).join('\n')}`)
    console.error('rebuild with: pnpm --filter @task-manager/app build')
    process.exitCode = 1
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}

await main()
