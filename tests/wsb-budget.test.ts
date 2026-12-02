import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import type { AppManifest } from '../src/types.js';
import { createDefaultProfile } from '../src/configuration.js';
import { generateRunner } from '../src/generator/runner.js';
import { generateWsb } from '../src/generator/wsb.js';
import { resolveAppDependencies } from '../src/generator/dependencies.js';

test('the complete catalog stays below the Windows command-line limit', () => {
  const apps = readdirSync('apps').filter((name) => name.endsWith('.json')).map((name) => JSON.parse(readFileSync(`apps/${name}`, 'utf8')) as AppManifest);
  const catalog = new Map(apps.map((app) => [app.id, app]));
  const profile = createDefaultProfile();
  profile.apps = apps.filter((app) => !app.ui?.dependencyOnly).map((app) => app.id);
  profile.features = { ...profile.features, mapHostDownloads: true, hostDownloadsWrite: true, dnsRecovery: true, disableSmartAppControl: true };
  const selected = resolveAppDependencies(profile.apps, catalog).map((id) => catalog.get(id)!);
  const wsb = generateWsb(profile, generateRunner(selected, profile.features));
  const xmlCommand = wsb.match(/<Command>([\s\S]*?)<\/Command>/)?.[1];
  assert.ok(xmlCommand, 'The WSB must contain its self-contained launch command');
  const command = xmlCommand.replace(/&(amp|quot|apos|lt|gt);/g, (_, entity) => ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' })[entity]!);
  // CreateProcessW permits 32,767 UTF-16 characters, including the final null.
  // Leave room for Windows to expand powershell.exe to its full path.
  console.log(`Full catalog LogonCommand length: ${command.length} characters`);
  assert.ok(command.length < 31_000, `LogonCommand is ${command.length} characters; reduce embedded duplication before adding more tools.`);
});
