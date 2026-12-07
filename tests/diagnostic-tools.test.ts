import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AppManifest } from '../src/types.js';
import { generateInstallBlock } from '../src/generator/provisioning-install.js';
import { resolveAppDependencies } from '../src/generator/dependencies.js';
const ids = ['detect-it-easy','windirstat','regscanner','fulleventlogview','taskschedulerview','autoruns','everything'];
const app = (id: string): AppManifest => JSON.parse(readFileSync('apps/' + id + '.json', 'utf8'));

test('new diagnostic tools use upstream portable archives and an explicit launch file', () => {
  for (const id of ids) {
    const tool = app(id);
    assert.equal(tool.install.type, 'zip');
    assert.match(tool.install.url, /^https:\/\/(github\.com|www\.nirsoft\.net|www\.voidtools\.com|download\.sysinternals\.com)\//);
    assert.equal(tool.detection.type, 'file');
    assert.equal(tool.actions?.[0].path, tool.detection.value);
    assert.equal(tool.actions?.[0].type, 'app');
    assert.equal(tool.ui?.recommended, false);
    assert.doesNotMatch(generateInstallBlock(tool), /-accepteula|\/AcceptEula|Install-Service|Set-ExecutionPolicy/i);
  }
  for (const id of ['detect-it-easy','everything']) {
    const tool = app(id);
    const block = generateInstallBlock(tool);
    assert.match(block, /OSArchitecture/);
    assert.ok(block.includes(tool.install.arm64Url!));
  }
  assert.match(generateInstallBlock(app('everything')), /EverythingARM64\.exe/);
  assert.match(generateInstallBlock(app('windirstat')), /WinDirStat\.exe/);
  assert.match(generateInstallBlock(app('autoruns')), /Autoruns64a\.exe/);
  assert.match(generateInstallBlock(app('autoruns')), /Autoruns64\.exe/);
});

test('diagnostic tools introduce no new runtime and share the existing Visual C++ dependency', () => {
  const catalog = new Map([...ids,'vcredist-x64'].map(id => [id,app(id)]));
  const order = resolveAppDependencies(ids, catalog);
  assert.deepEqual(order.filter(id => !ids.includes(id)), ['vcredist-x64']);
  assert.ok(order.indexOf('vcredist-x64') < order.indexOf('detect-it-easy'));
  assert.equal(app('vcredist-x64').ui?.dependencyOnly, true);
});
