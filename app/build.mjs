// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Builds the committed frontend artifacts: one `<page>-elm.js` per page, plus app.css.
// Also the shared half of check-fresh.mjs — the page map and the tool resolution live
// here once so the freshness check can never disagree with the build about either.
import { execFile } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)

export const appDir = dirname(fileURLToPath(import.meta.url))

// The page's own HTML names the module it mounts (`Elm.<Module>.init`), so the map is
// read from the pages rather than restated here, where it could drift from the truth.
export async function pages() {
  const files = await readdir(appDir)
  const artifacts = files.filter((f) => f.endsWith('-elm.js'))
  const found = []
  for (const artifact of artifacts) {
    const page = artifact.slice(0, -'-elm.js'.length)
    const html = await readFile(join(appDir, `${page}.html`), 'utf8')
    const module = html.match(/Elm\.([A-Za-z0-9_.]+)\.init/)?.[1]
    if (!module) throw new Error(`${page}.html mounts no Elm.<Module>.init; cannot build ${artifact}`)
    found.push({ page, module, artifact })
  }
  return found.sort((a, b) => a.page.localeCompare(b.page))
}

// npx cannot see the elm binary through pnpm's store layout; find the real executable.
export async function elmBinary() {
  const pnpmDir = join(appDir, '..', 'node_modules', '.pnpm')
  const entries = await readdir(pnpmDir)
  const elmPkg = entries.find((e) => e.startsWith('elm@'))
  if (!elmPkg) throw new Error('elm is not installed; run pnpm install at the workspace root')
  return join(pnpmDir, elmPkg, 'node_modules', 'elm', 'bin', 'elm')
}

export const tailwindBinary = join(appDir, 'node_modules', '.bin', 'tailwindcss')

export async function compileElm({ module, output }) {
  const elm = await elmBinary()
  await run(elm, ['make', `src/${module}.elm`, '--optimize', `--output=${output}`], { cwd: appDir })
}

export async function buildCss({ output }) {
  await run(tailwindBinary, ['-i', 'tailwind.src.css', '-o', output, '--minify'], { cwd: appDir })
}

async function main() {
  for (const { module, artifact } of await pages()) {
    await compileElm({ module, output: join(appDir, artifact) })
    console.log(`built ${artifact}`)
  }
  await buildCss({ output: join(appDir, 'app.css') })
  console.log('built app.css')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
