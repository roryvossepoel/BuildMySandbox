import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { encodeCompactBytes, generateWsb } from '../src/generator/wsb.js';
import { createDefaultProfile, SANDBOX_BOOLEAN_KEYS } from '../src/configuration.js';

const tags = {
  networking: 'Networking', clipboard: 'ClipboardRedirection', vGpu: 'vGPU',
  audioInput: 'AudioInput', videoInput: 'VideoInput', printerRedirection: 'PrinterRedirection', protectedClient: 'ProtectedClient',
} as const;

const entropyComment = (blocks: number) => '# ' + Array.from({ length: blocks }, (_, index) =>
  createHash('sha256').update(`bms-transport-${index}`).digest('base64')).join('') + '\n';

function commandFromWsb(xml: string): string {
  const command = xml.match(/<Command>([\s\S]*?)<\/Command>/)?.[1];
  assert.ok(command);
  return command.replace(/&(amp|quot|apos|lt|gt);/g, (_, entity) =>
    ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' })[entity]!);
}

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

test('compact transport preserves every byte using XML-safe single-code-unit characters', () => {
  const bytes = Uint8Array.from({ length: 256 }, (_, index) => index);
  const encoded = encodeCompactBytes(bytes);
  assert.match(encoded, /^[\u0100-\u01ff]{256}$/u);
  assert.equal(new Set(encoded).size, 256);
  assert.deepEqual(Uint8Array.from(encoded, (character) => character.charCodeAt(0) - 0x100), bytes);
});

test('large Unicode runners use compact transport and round-trip after XML decoding', () => {
  const runner = entropyComment(768) + 'Write-Host "café 🪣 — <xml> & O\'Brien"\r\n';
  const command = commandFromWsb(generateWsb(createDefaultProfile(), runner));
  const payload = command.match(/\$encoded = '([\u0100-\u01ff]+)'/u)?.[1];
  assert.ok(payload, 'The large safe payload must force the compact fallback');
  assert.equal(new Set(payload).size, 256, 'The fixture exercises the entire byte alphabet');
  const compressed = Buffer.from([...payload].map((character) => character.charCodeAt(0) - 0x100));
  assert.equal(gunzipSync(compressed).toString('utf8'), runner);
  assert.ok(command.length < 31_000);
});

test('setups exceeding the compact command budget report an actionable error', () => {
  assert.throws(() => generateWsb(createDefaultProfile(), entropyComment(1600)), /too large.*Select fewer tools/i);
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
