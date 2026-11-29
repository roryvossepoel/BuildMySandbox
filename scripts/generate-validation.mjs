import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { bundleTypeScript } from './typescript-tools.mjs';

const output = await mkdtemp(path.join(tmpdir(), 'bms-fixtures-'));
try {
  await bundleTypeScript(['scripts/validation-fixtures.ts'], output);
  await import(pathToFileURL(path.join(output, 'validation-fixtures.mjs')).href);
} finally {
  await rm(output, { recursive: true, force: true });
}
