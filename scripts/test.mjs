import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { bundleTypeScript } from './typescript-tools.mjs';

const tests = (await readdir('tests')).filter((name) => name.endsWith('.test.ts')).sort();
if (!tests.length) throw new Error('No generator regression tests found.');

const output = await mkdtemp(path.join(tmpdir(), 'bms-tests-'));
try {
  await bundleTypeScript(tests.map((name) => path.join('tests', name)), output);
  const result = spawnSync(process.execPath, [
    '--test',
    ...tests.map((name) => path.join(output, name.replace(/\.ts$/, '.mjs'))),
  ], { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  await rm(output, { recursive: true, force: true });
}
