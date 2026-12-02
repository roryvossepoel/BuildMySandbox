import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AppManifest } from '../src/types.js';
import { generateInstallBlock } from '../src/generator/provisioning-install.js';
import { generateProvisioningArtifacts } from '../src/generator/runner.js';
import { createDefaultProfile } from '../src/configuration.js';
import { generateWsb } from '../src/generator/wsb.js';

const winget: AppManifest = JSON.parse(readFileSync('apps/winget.json', 'utf8'));

test('WinGet is opt-in and uses the official stable Sandbox bootstrap', () => {
  assert.deepEqual(winget.architectures, ['x64', 'arm64']);
  assert.equal(winget.ui?.recommended, false);
  assert.equal(winget.actions?.[0].arguments, '/k winget --version');
  const code = generateInstallBlock(winget);
  assert.match(code, /Install-Module -Name Microsoft\.WinGet\.Client -Repository PSGallery/);
  assert.match(code, /Repair-WinGetPackageManager -AllUsers/);
  assert.match(code, /Add-AppxPackage -RegisterByFamilyName/);
  assert.match(code, /--version/);
  assert.match(code, /-TimeoutSeconds 900 -ChildReportsProgress/);
  assert.doesNotMatch(code, /IncludePrerelease|Set-PSRepository|winget install|Download-File/);
  const none = generateProvisioningArtifacts([]);
  assert.doesNotMatch(none.runner, /Repair-WinGetPackageManager/);
  const selected = generateProvisioningArtifacts([winget]);
  assert.ok(selected.retryScripts.winget.includes(code));
  assert.ok(selected.runner.includes("& 'C:\\SandboxToolbox\\Retry\\winget.ps1'"));
  const profile = createDefaultProfile();
  profile.apps = ['winget'];
  assert.match(generateWsb(profile, selected.runner), /<LogonCommand>/);
});
