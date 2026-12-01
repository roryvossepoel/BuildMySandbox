import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createDefaultProfile, parseConfiguration, serializeConfiguration, type ConfigurationCatalog } from '../src/configuration.js';
import { createConfigurationStore, SAVED_CONFIGURATION_KEY } from '../src/configuration-store.js';

const catalog: ConfigurationCatalog = new Map([
  ...Array.from({ length: 25 }, (_, i) => [`app-${i}`, {}] as const),
  ['runtime', { ui: { dependencyOnly: true } }],
]);

function fullProfile() {
  const profile = createDefaultProfile();
  profile.id = 'my-test-setup';
  profile.name = 'My complete setup';
  profile.description = 'Unicode and symbols: café & tools';
  profile.apps = ['app-1', 'app-2'];
  profile.sandbox = { memoryMB: 12288, networking: true, clipboard: true, vGpu: true, audioInput: true, videoInput: true, printerRedirection: true, protectedClient: true };
  profile.features = Object.fromEntries(Object.keys(profile.features!).map((key) => [key, true]));
  profile.mappedFolders = [
    { hostFolder: 'C:\\Test & tools', sandboxFolder: 'C:\\Work', readOnly: true },
    { hostFolder: '%USERPROFILE%\\Documents', readOnly: false },
  ];
  return profile;
}

function memoryStorage(initial?: string) {
  const values = new Map<string, string>(initial ? [[SAVED_CONFIGURATION_KEY, initial]] : []);
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

test('canonical export/import retains every setting, feature and mapping', () => {
  const profile = fullProfile();
  const serialized = serializeConfiguration(profile);
  assert.equal(JSON.parse(serialized).version, 2);
  assert.deepEqual(parseConfiguration(serialized, catalog), { profile, warnings: [] });
});

test('legacy v1 Export imports without inheriting host-sharing or fix flags', () => {
  const old = { version: 1, exportedAt: '2026-01-01T00:00:00Z', apps: ['app-3'], sandbox: { memoryMB: 6144, networking: true, clipboard: true, vGpu: true } };
  const { profile } = parseConfiguration(old, catalog);
  assert.deepEqual(profile.apps, ['app-3']);
  assert.equal(profile.sandbox.memoryMB, 6144);
  assert.equal(profile.sandbox.clipboard, true);
  for (const key of ['mapHostDownloads', 'hostDownloadsWrite', 'dnsRecovery', 'disableSmartAppControl']) assert.equal(profile.features![key], false);
});

test('old raw-profile bundle format is importable, including existing features', () => {
  const oldBundle = { $schema: '../schemas/profile.schema.json', ...fullProfile() };
  assert.deepEqual(parseConfiguration(oldBundle, catalog).profile, fullProfile());
});

test('unknown tools are reported; dependency-only tools do not become selections', () => {
  const profile = fullProfile();
  profile.apps = ['app-1', 'app-1', 'removed-tool', 'runtime', 'app-2'];
  const imported = parseConfiguration(profile, catalog);
  assert.deepEqual(imported.profile.apps, ['app-1', 'app-2']);
  assert.match(imported.warnings.join(' '), /removed-tool/);
  assert.match(imported.warnings.join(' '), /dependency-only/);
});

test('twenty selectable tools are allowed; twenty-one are rejected without truncation', () => {
  const profile = createDefaultProfile();
  profile.apps = [...Array.from({ length: 20 }, (_, i) => `app-${i}`), 'runtime'];
  assert.equal(parseConfiguration(profile, catalog).profile.apps.length, 20);
  profile.apps.push('app-20');
  assert.throws(() => parseConfiguration(profile, catalog), /at most 20/);
});

test('invalid types, unsupported formats and inconsistent write access are rejected', () => {
  const base = fullProfile();
  for (const [value, pattern] of [
    [{ ...base, sandbox: { ...base.sandbox, clipboard: 'false' } }, /must be true or false/],
    [{ ...base, sandbox: { ...base.sandbox, memoryMB: '8192' } }, /memory/],
    [{ ...base, sandbox: { ...base.sandbox, memoryMB: 1.5 } }, /memory/],
    [{ ...base, features: { dnsRecovery: 'true' } }, /must be true or false/],
    [{ ...base, features: { mapHostDownloads: false, hostDownloadsWrite: true } }, /requires Map host Downloads/],
    [{ ...base, apps: ['app-1', 123] }, /array/],
    [{ ...base, mappedFolders: [{ hostFolder: 'relative\\path', readOnly: true }] }, /absolute Windows path/],
    [{ ...base, mappedFolders: [{ hostFolder: 'C:\\Share' }] }, /read-only/],
    [{ version: 99, profile: base }, /Unsupported configuration version/],
    [[], /must be an object/],
  ] as const) assert.throws(() => parseConfiguration(value, catalog), pattern);
  assert.throws(() => parseConfiguration('{invalid json', catalog), /not valid JSON/);
  assert.throws(() => parseConfiguration(' '.repeat(1_000_001), catalog), /1 MB/);
});

test('networking-disabled imports fail explicitly rather than silently enabling it', () => {
  const profile = fullProfile();
  profile.sandbox.networking = false;
  assert.throws(() => parseConfiguration(profile, catalog), /needs internet access/);
  assert.equal(profile.sandbox.networking, false);
});

test('all checked-in legacy profiles remain importable against the real catalog', () => {
  const actualCatalog = new Map(readdirSync(join(process.cwd(), 'apps')).filter((file) => file.endsWith('.json')).map((file) => {
    const app = JSON.parse(readFileSync(join(process.cwd(), 'apps', file), 'utf8'));
    return [app.id, app];
  }));
  for (const file of readdirSync(join(process.cwd(), 'profiles')).filter((file) => file.endsWith('.json'))) {
    assert.doesNotThrow(() => parseConfiguration(readFileSync(join(process.cwd(), 'profiles', file), 'utf8'), actualCatalog), file);
  }
});

test('new sessions stay empty and do not overwrite a saved setup before an edit', () => {
  const saved = serializeConfiguration(fullProfile());
  const storage = memoryStorage(saved);
  const store = createConfigurationStore(catalog, storage);
  assert.deepEqual(store.getProfile(), createDefaultProfile());
  assert.equal(store.hasPreviousSetup(), true);
  assert.equal(storage.getItem(SAVED_CONFIGURATION_KEY), saved);
  store.restorePrevious();
  assert.deepEqual(store.getProfile(), fullProfile());
  assert.equal(store.hasPreviousSetup(), false);
});

test('edits save the same canonical document; sensitive options still require explicit restore next visit', () => {
  const storage = memoryStorage();
  const store = createConfigurationStore(catalog, storage);
  store.replaceProfile(fullProfile());
  assert.equal(storage.getItem(SAVED_CONFIGURATION_KEY), serializeConfiguration(fullProfile()));
  const nextVisit = createConfigurationStore(catalog, storage);
  assert.equal(nextVisit.getProfile().features!.mapHostDownloads, false);
  assert.deepEqual(nextVisit.getProfile().apps, []);
  nextVisit.restorePrevious();
  assert.equal(nextVisit.getProfile().features!.hostDownloadsWrite, true);
  assert.equal(nextVisit.getProfile().features!.dnsRecovery, true);
});

test('invalid imports leave the current and saved setup intact', () => {
  const storage = memoryStorage();
  const store = createConfigurationStore(catalog, storage);
  store.replaceProfile(fullProfile());
  const saved = storage.getItem(SAVED_CONFIGURATION_KEY);
  assert.throws(() => store.import({ version: 3 }), /Unsupported/);
  assert.deepEqual(store.getProfile(), fullProfile());
  assert.equal(storage.getItem(SAVED_CONFIGURATION_KEY), saved);
  const copy = store.getProfile();
  copy.apps.length = 0;
  assert.deepEqual(store.getProfile().apps, ['app-1', 'app-2']);
});

test('blocked storage does not prevent configuration changes or export', () => {
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const store = createConfigurationStore(catalog, blocked);
  store.replaceProfile(fullProfile());
  assert.equal(store.canSaveLocally(), false);
  assert.equal(store.hasPreviousSetup(), false);
  assert.deepEqual(parseConfiguration(serializeConfiguration(store.getProfile()), catalog).profile, fullProfile());
});
