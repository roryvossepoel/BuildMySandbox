import { mkdir, readFile, readdir, rm, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { AppManifest, SandboxProfile } from '../src/types.js';
import { generateProvisioningArtifacts } from '../src/generator/runner.js';
import { generateWsb } from '../src/generator/wsb.js';
import { resolveAppDependencies } from '../src/generator/dependencies.js';
import { serializeConfiguration, MAX_SELECTED_TOOLS } from '../src/configuration.js';
import { catalogStressSelections } from './catalog-stress.js';
import { psQuote } from '../src/generator/powershell.js';

const apps: AppManifest[] = [];
for (const file of (await readdir('apps')).filter((name) => name.endsWith('.json')).sort()) {
  apps.push(JSON.parse(await readFile(path.join('apps', file), 'utf8')));
}

function profileFor(id: string, selected: string[], features = {}): SandboxProfile {
  return {
    id,
    name: id,
    sandbox: {
      memoryMB: 8192,
      networking: true,
      clipboard: false,
      vGpu: false,
      audioInput: false,
      videoInput: false,
      printerRedirection: false,
      protectedClient: false,
    },
    apps: selected,
    features: {
      mapHostDownloads: false,
      hostDownloadsWrite: false,
      dnsRecovery: false,
      disableSmartAppControl: false,
      ...features,
    },
    mappedFolders: [],
  };
}

const fullProfile = profileFor('all-apps-all-options', apps.filter((app) => !app.ui?.dependencyOnly).map((app) => app.id), {
  mapHostDownloads: true, hostDownloadsWrite: true, dnsRecovery: true, disableSmartAppControl: true,
});
fullProfile.sandbox = Object.fromEntries(Object.entries(fullProfile.sandbox).map(([key, value]) => [key, typeof value === 'boolean' ? true : value]));

const syntaxProfiles = [
  profileFor('empty', []),
  profileFor('single-cmtrace', ['cmtrace-open']),
  fullProfile,
  profileFor('large-legal-build', catalogStressSelections(apps)[0], fullProfile.features),
];
const defaultManualProfiles = [
  profileFor('01-browsers', ['google-chrome', 'firefox']),
  profileFor('02-toolbox', ['vscode', 'cmtrace-open', 'powershell7', 'pstools']),
  profileFor('03-host-downloads-readonly', ['7zip'], { mapHostDownloads: true }),
  profileFor('05-winget', ['winget']),
  profileFor('06-package-managers', ['winget', 'chocolatey', 'scoop', 'unigetui']),
  profileFor('07-scoop', ['scoop']),
  profileFor('08-diagnostic-tools', ['detect-it-easy', 'windirstat', 'regscanner', 'fulleventlogview', 'taskschedulerview', 'autoruns', 'everything']),
  profileFor('04-packaging-tools', ["installedappview","installedpackagesview","lessmsi","dependencies","winmerge","registrychangesview","hashmyfiles"], { mapHostDownloads: true }),
];
// Let manual testers copy commands and logs between the host and Sandbox.
for (const profile of defaultManualProfiles) {
  profile.sandbox.clipboard = true;
}
// Generate all three WinRust variants without enabling host sharing.
defaultManualProfiles.push(profileFor('09-winrust', ['winrust']));
const manualProfiles = defaultManualProfiles.flatMap((profile) => [
  profile,
  {
    ...structuredClone(profile),
    id: `${profile.id}-dns-recovery`,
    name: `${profile.name}-dns-recovery`,
    features: { ...profile.features, dnsRecovery: true },
  },
  {
    ...structuredClone(profile),
    id: `${profile.id}-dns-appcontrol`,
    name: `${profile.name}-dns-appcontrol`,
    features: { ...profile.features, dnsRecovery: true, disableSmartAppControl: true },
  },
]);

const output = path.resolve('validation-output');
await rm(output, { recursive: true, force: true });
await mkdir(path.join(output, 'manual'), { recursive: true });

for (const profile of [...syntaxProfiles, ...manualProfiles]) {
  const catalog = new Map(apps.map((app) => [app.id, structuredClone(app)]));
  const selected = resolveAppDependencies(profile.apps, catalog).map((id) => catalog.get(id)!);
  const artifacts = generateProvisioningArtifacts(selected, profile.features);
  const syntaxFolder = path.join(output, 'powershell', profile.id);
  await mkdir(path.join(syntaxFolder, 'retry'), { recursive: true });
  for (const [name, script] of Object.entries({ runner: artifacts.runner, ui: artifacts.ui, helpers: artifacts.helpers })) {
    await writeFile(path.join(syntaxFolder, `${name}.ps1`), '\uFEFF' + script, 'utf8');
  }
  for (const [id, script] of Object.entries(artifacts.retryScripts)) {
    await writeFile(path.join(syntaxFolder, 'retry', `${id}.ps1`), '\uFEFF' + script, 'utf8');
  }
  // Keep full-catalog PowerShell syntax coverage, even when the catalog is
  // larger than the selectable tool limit. Only export legal WSB selections.
  if (profile.apps.length > MAX_SELECTED_TOOLS) continue;
  const wsb = generateWsb(profile, artifacts.runner);
  await writeFile(path.join(syntaxFolder, `${profile.id}.wsb`), wsb, 'utf8');
  if (manualProfiles.includes(profile)) {
    await writeFile(path.join(output, 'manual', `${profile.id}.wsb`), wsb, 'utf8');
    await writeFile(path.join(output, 'manual', `${profile.id}.json`), serializeConfiguration(profile), 'utf8');
  }
}

// Safe transport fixtures execute only a marker write, never any provisioning.
// The deterministic comment compresses to about 25 KB: too large for base64,
// but comfortably within the compact command budget.
const marker = 'café 🪣 — “quoted” <xml> & O\'Brien\nsecond line';
const markerScript = `[IO.File]::WriteAllText($env:BMS_TRANSPORT_MARKER, ${psQuote(marker)}, [Text.Encoding]::UTF8)\n`;
const entropyComment = '# ' + Array.from({ length: 768 }, (_, index) =>
  createHash('sha256').update(`bms-transport-${index}`).digest('base64')).join('') + '\n';
for (const [mode, runner] of [['base64', markerScript], ['compact', entropyComment + markerScript]]) {
  const folder = path.join(output, 'powershell', 'transport', mode);
  await mkdir(folder, { recursive: true });
  const wsb = generateWsb(profileFor(`transport-${mode}`, []), runner);
  if (wsb.includes('$encoded = &apos;') !== (mode === 'compact')) {
    throw new Error(`The ${mode} transport fixture selected the wrong encoding.`);
  }
  await writeFile(path.join(folder, 'runner.ps1'), '\uFEFF' + runner, 'utf8');
  await writeFile(path.join(folder, 'expected-marker.txt'), marker, 'utf8');
  await writeFile(path.join(folder, `transport-${mode}.wsb`), wsb, 'utf8');
}
await copyFile('public/installers/install-google-chrome.ps1', path.join(output, 'powershell', 'install-google-chrome.ps1'));
await copyFile('docs/branch-testing.md', path.join(output, 'manual', 'TESTING.md'));
console.log(`Generated ${syntaxProfiles.length + manualProfiles.length} script sets, two safe transport fixtures and ${manualProfiles.length} manual Sandbox test files in validation-output/.`);
