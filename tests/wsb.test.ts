import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { generateWsb } from '../src/generator/wsb.js';
import { createDefaultProfile, SANDBOX_BOOLEAN_KEYS } from '../src/configuration.js';

const tags = {
  networking: 'Networking', clipboard: 'ClipboardRedirection', vGpu: 'vGPU',
  audioInput: 'AudioInput', videoInput: 'VideoInput', printerRedirection: 'PrinterRedirection', protectedClient: 'ProtectedClient',
} as const;

test('empty setup emits all eight settings and explicitly disables optional host integration', () => {
  const xml = generateWsb(createDefaultProfile(), 'Write-Host ready');
  assert.match(xml, /<MemoryInMB>8192<\/MemoryInMB>/);
  assert.match(xml, /<Networking>Enable<\/Networking>/);
  for (const key of SANDBOX_BOOLEAN_KEYS.filter((key) => key !== 'networking')) {
    assert.ok(xml.includes(`<${tags[key]}>Disable</${tags[key]}>`), key);
  }
  assert.doesNotMatch(xml, /<VGpu>|<MappedFolders>/);
});

test('each Sandbox toggle controls the matching Microsoft XML element', () => {
  for (const key of SANDBOX_BOOLEAN_KEYS) {
    for (const enabled of [true, false]) {
      const profile = createDefaultProfile();
      profile.sandbox[key] = enabled;
      const xml = generateWsb(profile);
      assert.ok(xml.includes(`<${tags[key]}>${enabled ? 'Enable' : 'Disable'}</${tags[key]}>`), `${key}=${enabled}`);
    }
  }
});

test('Host Downloads maps to the displayed destination and defaults to read-only', () => {
  const profile = createDefaultProfile();
  profile.features!.mapHostDownloads = true;
  let xml = generateWsb(profile);
  assert.ok(xml.includes('<HostFolder>%USERPROFILE%\\Downloads</HostFolder>'));
  assert.ok(xml.includes('<SandboxFolder>C:\\Users\\WDAGUtilityAccount\\Downloads\\Host Downloads</SandboxFolder>'));
  assert.match(xml, /<ReadOnly>true<\/ReadOnly>/);
  profile.features!.hostDownloadsWrite = true;
  xml = generateWsb(profile);
  assert.match(xml, /<ReadOnly>false<\/ReadOnly>/);
  profile.features!.mapHostDownloads = false;
  assert.doesNotMatch(generateWsb(profile), /<MappedFolders>/);
});

test('custom folder mappings retain access settings, escape XML and do not mutate the profile', () => {
  const profile = createDefaultProfile();
  profile.mappedFolders = [
    { hostFolder: 'C:\\A & B', sandboxFolder: 'C:\\A < B "quoted"', readOnly: false },
    { hostFolder: "C:\\O'Brien", readOnly: true },
  ];
  profile.features!.mapHostDownloads = true;
  const before = structuredClone(profile);
  const xml = generateWsb(profile);
  assert.ok(xml.includes('<HostFolder>C:\\A &amp; B</HostFolder>'));
  assert.ok(xml.includes('<SandboxFolder>C:\\A &lt; B &quot;quoted&quot;</SandboxFolder>'));
  assert.ok(xml.includes('<HostFolder>C:\\O&apos;Brien</HostFolder>'));
  assert.equal((xml.match(/<MappedFolder>/g) ?? []).length, 3);
  assert.equal((xml.match(/<SandboxFolder>/g) ?? []).length, 2);
  generateWsb(profile);
  assert.deepEqual(profile, before);
});

test('embedded bootstrap round-trips Unicode PowerShell and never waits for DNS before the Toolbox', () => {
  const profile = createDefaultProfile();
  profile.features!.dnsRecovery = true;
  const runner = 'Write-Host "café 🪣"\r\n$Value = "A & B"';
  const xml = generateWsb(profile, runner);
  const payload = xml.match(/FromBase64String\(&apos;([A-Za-z0-9+/=]+)&apos;\)/)?.[1];
  assert.ok(payload);
  assert.equal(gunzipSync(Buffer.from(payload, 'base64')).toString('utf8'), runner);
  assert.doesNotMatch(xml, /Resolve-DnsName|Start-Sleep|netsh|Set-DnsClientServerAddress|while/);
  assert.equal((xml.match(/powershell\.exe -NoLogo -NoProfile -WindowStyle Hidden /g) ?? []).length, 2,
    'Both the bootstrap and its runner must start with their console hidden');
});

test('WSB generation is independent of browser localStorage', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('Browser state must not be read'); } });
  try {
    assert.doesNotThrow(() => generateWsb(createDefaultProfile(), 'Write-Host ready'));
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
