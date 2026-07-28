// A disposable Taskwarrior store for one spec file: a temp data dir plus a test
// .taskrc pointing at it, so tests exercise the REAL `task` binary against
// throwaway state and never touch the user's `.task/`. Taskwarrior is the
// real owned dependency here (the Postgres analogue) — run for real, not mocked.

import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

const HERE = dirname(fileURLToPath(import.meta.url));
// service-test -> server -> workspace -> mcp/taskrc.uda-snippet
const UDA_SNIPPET = resolve(HERE, '..', '..', 'mcp', 'taskrc.uda-snippet');

// Create the temp store and write its .taskrc. The UDA block is appended from
// the same snippet `npm run setup` installs, so modify()/PATCH attributes
// (gtdparent, context, …) resolve exactly as in production.
export async function createTestStore({ taskBin = 'task' } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'tasks-service-test-'));
  const dataDir = join(dir, 'task');
  const taskrc = join(dir, 'taskrc');
  const sidecarPath = join(dir, 'gtd-sidecar.json');

  await mkdir(dataDir, { recursive: true });
  const udas = await readFile(UDA_SNIPPET, 'utf8');
  // rc.confirmation/rc.json.array are set per-invocation by TaskService; here we
  // only need the data location + the UDA declarations.
  await writeFile(taskrc, `data.location=${dataDir}\n\n${udas}\n`);

  return {
    taskrc,
    sidecarPath,
    // Raw CLI against the disposable store — the seed path for state the service
    // has no API to create (recurring templates). Store fixture, not a mock: it
    // drives the same real `task` binary TaskService does.
    async seed(args) {
      const { stdout } = await execFileAsync(
        taskBin,
        [`rc:${taskrc}`, 'rc.confirmation=off', ...args],
        { encoding: 'utf8' },
      );
      return stdout;
    },
    // Truncate: wipe the store between tests so each test arranges its own world
    // and depends on nothing another left behind. Taskwarrior 3.x keeps all
    // state in a single `taskchampion.sqlite3` (no flat *.data files), so the
    // clean truncate is to remove the whole data dir and recreate it empty.
    async reset() {
      await rm(dataDir, { recursive: true, force: true });
      await mkdir(dataDir, { recursive: true });
      await rm(sidecarPath, { force: true });
    },
    async destroy() {
      await rm(dir, { recursive: true, force: true });
    },
  };
}
