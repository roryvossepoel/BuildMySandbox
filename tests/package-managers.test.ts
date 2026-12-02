import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AppManifest } from '../src/types.js';
import { generateInstallBlock } from '../src/generator/provisioning-install.js';
import { generateProvisioningArtifacts } from '../src/generator/runner.js';
import { resolveAppDependencies } from '../src/generator/dependencies.js';
const app = (id: string): AppManifest => JSON.parse(readFileSync('apps/' + id + '.json', 'utf8'));

test('Chocolatey and Scoop use their official installer and working CLI detection', () => {
  const choco = app('chocolatey'), scoop = app('scoop');
  assert.match(choco.install.url, /^https:\/\/github\.com\/chocolatey\/choco\/releases\/download\//);
  assert.equal(choco.install.type, 'msi');
  assert.match(generateInstallBlock(choco), /\/qn \/norestart/);
  assert.match(choco.detection.value, /choco\.exe' --version/);
  assert.equal(scoop.install.url, 'https://get.scoop.sh');
  assert.equal(scoop.install.type, 'script');
  assert.match(scoop.detection.value, /scoop\.cmd/);
  assert.match(scoop.detection.value, /--version/);
  const scoopBlock = generateInstallBlock(scoop);
  assert.match(scoopBlock, /SCOOP_NOINSTALL/);
  assert.match(scoopBlock, /function Expand-ZipArchive/);
  assert.match(scoopBlock, /Expand-Zip -ZipPath \$path -DestinationPath \$to/);
  assert.match(scoopBlock, /Install-Scoop \| ForEach-Object/);
  assert.match(scoopBlock, /-ChildReportsProgress/);
  assert.doesNotMatch(scoopBlock, /Microsoft\.PowerShell\.Archive\\Expand-Archive/);
  for (const tool of [choco,scoop]) {
    assert.equal(tool.ui?.recommended, false);
    assert.deepEqual(tool.dependencies, []);
    assert.equal(tool.actions?.[0].uiLabel, 'Open CLI');
    assert.doesNotMatch(generateInstallBlock(tool), /Set-ExecutionPolicy.*CurrentUser|choco install|scoop install/);
  }
});

test('UniGetUI selects the native portable archive and only its runtime dependencies', () => {
  const gui = app('unigetui');
  const catalog = new Map(['winget','chocolatey','scoop','unigetui','vcredist-x64','webview2'].map(id => [id,app(id)]));
  const order = resolveAppDependencies(['unigetui'],catalog);
  assert.deepEqual(order,['vcredist-x64','webview2','unigetui']);
  assert.match(generateInstallBlock(gui), /OSArchitecture/);
  assert.ok(generateInstallBlock(gui).includes(gui.install.arm64Url!));
  const artifacts = generateProvisioningArtifacts(order.map(id => catalog.get(id)!));
  assert.match(artifacts.ui, /'UniGetUI' = 'auto'/);
  assert.match(artifacts.ui, /Get-BmsNativeArchitecture/);
  assert.match(artifacts.ui, /GetEnvironmentVariable\('Path', \$scope\)/);
  assert.match(artifacts.ui, /ChocolateyInstall/);
  assert.doesNotMatch(generateProvisioningArtifacts([app('winget')]).ui, /GetEnvironmentVariable\('Path', \$scope\)/);
  assert.match(artifacts.helpers, /WorkingDirectory = Split-Path -Parent \$FilePath/);
});
