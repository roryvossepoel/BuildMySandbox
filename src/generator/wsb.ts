import { gzip } from 'pako';
import type { SandboxProfile } from '../types.js';

const boolSetting = (value: boolean) => value ? 'Enable' : 'Disable';
const commandLengthLimit = 31_000;

const escapeXml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function encodeCompactBytes(bytes: Uint8Array): string {
  // One UTF-16 code unit per byte. This range contains no XML delimiters,
  // PowerShell quotes, whitespace, controls or surrogate code points.
  let encoded = '';
  for (const byte of bytes) encoded += String.fromCharCode(0x100 + byte);
  return encoded;
}

function buildBootstrap(compressed: Uint8Array, compact: boolean): string {
  const decode = compact
    ? `$encoded = '${encodeCompactBytes(compressed)}'; [byte[]]$bytes = New-Object byte[] $encoded.Length; for ($i = 0; $i -lt $encoded.Length; $i++) { $bytes[$i] = [int]$encoded[$i] - 256 };`
    : `$bytes = [Convert]::FromBase64String('${bytesToBase64(compressed)}');`;
  return `$root = 'C:\\SandboxToolbox'; New-Item -Path $root -ItemType Directory -Force | Out-Null; $runnerPath = Join-Path $root 'runner.ps1'; ${decode} $input = [System.IO.MemoryStream]::new($bytes); $gzip = [System.IO.Compression.GZipStream]::new($input, [System.IO.Compression.CompressionMode]::Decompress); $reader = [System.IO.StreamReader]::new($gzip, [System.Text.Encoding]::UTF8); $script = $reader.ReadToEnd(); $reader.Dispose(); $gzip.Dispose(); $input.Dispose(); [System.IO.File]::WriteAllText($runnerPath, $script, [System.Text.Encoding]::UTF8); powershell.exe -NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File $runnerPath`;
}

function buildRunnerCommand(runner: string): string {
  const compressed = gzip(new TextEncoder().encode(runner), { level: 9 });
  const commandFor = (compact: boolean) =>
    `powershell.exe -NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command "${buildBootstrap(compressed, compact)}"`;
  let command = commandFor(false);
  if (command.length >= commandLengthLimit) command = commandFor(true);
  if (command.length >= commandLengthLimit) {
    throw new Error('This Sandbox setup is too large for Windows to start. Select fewer tools and download it again.');
  }
  return command;
}

export function generateWsb(profile: SandboxProfile, runner?: string): string {
  const memory = profile.sandbox.memoryMB ?? 8192;
  const networking = boolSetting(profile.sandbox.networking !== false);
  const clipboard = boolSetting(profile.sandbox.clipboard === true);
  const vGpu = boolSetting(profile.sandbox.vGpu === true);
  const audioInput = boolSetting(profile.sandbox.audioInput === true);
  const videoInput = boolSetting(profile.sandbox.videoInput === true);
  const printerRedirection = boolSetting(profile.sandbox.printerRedirection === true);
  const protectedClient = boolSetting(profile.sandbox.protectedClient === true);

  const mappedFolders = [...(profile.mappedFolders ?? [])];
  if (profile.features?.mapHostDownloads) {
    mappedFolders.push({
      hostFolder: '%USERPROFILE%\\Downloads',
      sandboxFolder: 'C:\\Users\\WDAGUtilityAccount\\Downloads\\Host Downloads',
      readOnly: profile.features.hostDownloadsWrite !== true,
    });
  }

  const mappedFoldersXml = mappedFolders.length
    ? `\n  <MappedFolders>\n${mappedFolders
        .map((folder) => {
          const sandboxFolderXml = folder.sandboxFolder
            ? `\n      <SandboxFolder>${escapeXml(folder.sandboxFolder)}</SandboxFolder>`
            : '';
          return `    <MappedFolder>\n      <HostFolder>${escapeXml(folder.hostFolder)}</HostFolder>${sandboxFolderXml}\n      <ReadOnly>${folder.readOnly ? 'true' : 'false'}</ReadOnly>\n    </MappedFolder>`;
        })
        .join('\n')}\n  </MappedFolders>`
    : '';

  const command = runner
    ? buildRunnerCommand(runner)
    : 'powershell.exe -NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File C:\\SandboxBuilder\\runner.ps1';

  return `<Configuration>\n  <MemoryInMB>${memory}</MemoryInMB>\n  <Networking>${networking}</Networking>\n  <ClipboardRedirection>${clipboard}</ClipboardRedirection>\n  <vGPU>${vGpu}</vGPU>\n  <AudioInput>${audioInput}</AudioInput>\n  <VideoInput>${videoInput}</VideoInput>\n  <PrinterRedirection>${printerRedirection}</PrinterRedirection>\n  <ProtectedClient>${protectedClient}</ProtectedClient>${mappedFoldersXml}\n  <LogonCommand>\n    <Command>${escapeXml(command)}</Command>\n  </LogonCommand>\n</Configuration>\n`;
}
