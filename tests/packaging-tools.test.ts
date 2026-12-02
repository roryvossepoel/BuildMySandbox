import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AppManifest } from '../src/types.js';
import { generateInstallBlock } from '../src/generator/provisioning-install.js';
import { generateProvisioningArtifacts } from '../src/generator/runner.js';
import { resolveAppDependencies } from '../src/generator/dependencies.js';
const ids = ["installedappview","installedpackagesview","lessmsi","dependencies","winmerge","registrychangesview","hashmyfiles"];
const app = (id: string): AppManifest => JSON.parse(readFileSync('apps/' + id + '.json', 'utf8'));
test('packaging tools download directly and retain complete archives', () => {
  for (const id of ids) {
    const tool = app(id);
    assert.equal(tool.install.type, 'zip');
    assert.match(tool.install.url, /^https:\/\/(www\.nirsoft\.net|github\.com)\//);
    assert.ok(tool.architectures?.includes('arm64'));
    assert.equal(tool.actions?.[0].type, 'app');
    assert.ok(tool.actions?.[0].path?.startsWith(tool.install.extractTo + '\\'));
    const code = generateInstallBlock(tool);
    assert.ok(code.includes(tool.install.url));
    assert.match(code, /Checking installation/);
  }
});
test('WinMerge selects one of its pinned native archives and uses the same launch path', () => {
  const tool = app('winmerge');
  const code = generateInstallBlock(tool);
  assert.match(code, /OSArchitecture/);
  assert.ok(code.includes(tool.install.arm64Url!));
  assert.ok(code.includes(tool.install.url));
  assert.match(code, /'ARM64'/);
  assert.equal(tool.detection.value, tool.actions?.[0].path);
});
test('Dependencies adds only the runtime; runtime has no launch action', () => {
  const catalog = new Map([...ids,'vcredist-x64'].map(id => [id,app(id)]));
  const order = resolveAppDependencies(ids, catalog);
  assert.ok(order.indexOf('vcredist-x64') < order.indexOf('dependencies'));
  assert.equal(order.length, ids.length + 1);
  assert.equal(app('vcredist-x64').ui?.dependencyOnly, true);
  assert.deepEqual(app('vcredist-x64').actions, []);
  const runtime = generateInstallBlock(app('vcredist-x64'));
  assert.match(runtime, /Installed -ne 1/);
  assert.match(runtime, /Checking installation/);
  const artifacts = generateProvisioningArtifacts(order.map(id => catalog.get(id)!));
  for (const id of order) {
    assert.ok(artifacts.runner.includes("& 'C:\\SandboxToolbox\\Retry\\" + id + ".ps1'"));
    assert.ok(artifacts.retryScripts[id].includes(generateInstallBlock(catalog.get(id)!)));
  }
});
