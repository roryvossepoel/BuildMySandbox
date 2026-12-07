import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import type { AppManifest } from '../src/types.js';
import { createDefaultProfile, MAX_SELECTED_TOOLS } from '../src/configuration.js';
import { generateRunner } from '../src/generator/runner.js';
import { generateWsb } from '../src/generator/wsb.js';
import { catalogStressSelections, resolveSelection, stressFeatures } from '../scripts/catalog-stress.js';

test('large legal catalog selections stay below the Windows command-line limit', () => {
  const apps = readdirSync('apps').filter(name => name.endsWith('.json')).map(name => JSON.parse(readFileSync('apps/' + name, 'utf8')) as AppManifest);
  const selections = catalogStressSelections(apps);
  let largest = 0;
  let largestIds: string[] = [];
  for (const ids of selections) {
    assert.ok(ids.length <= MAX_SELECTED_TOOLS);
    const profile = createDefaultProfile();
    profile.apps = ids;
    profile.features = { ...profile.features, ...stressFeatures };
    const selected = resolveSelection(apps, ids);
    const wsb = generateWsb(profile, generateRunner(selected, profile.features));
    const xmlCommand = wsb.match(/<Command>([\s\S]*?)<\/Command>/)?.[1];
    assert.ok(xmlCommand, 'The WSB must contain its self-contained launch command');
    const command = xmlCommand.replace(/&(amp|quot|apos|lt|gt);/g, (_, entity) => ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' })[entity]!);
    assert.ok(command.length < 31_000, 'LogonCommand exceeded the safety limit: ' + ids.join(', '));
    if (command.length > largest) { largest = command.length; largestIds = ids; }
  }
  console.log('Largest sampled legal LogonCommand: ' + largest + ' characters across ' + selections.length + ' builds; ' + largestIds.join(', '));
});
