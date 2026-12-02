import type { AppManifest } from '../types.js';
import chromeInstaller from 'virtual:bms-chrome-installer';
import { wingetBootstrap } from './winget.js';
import { psQuote, utf8Base64, utf8FileBase64 } from './powershell.js';

export function generateInstallBlock(app: AppManifest): string {
  if (app.id === 'webview2') return 'Invoke-BmsWebView2Install';
  const fileName = app.install.fileName ?? app.id + '.download';
  const downloadPath = 'C:\\SandboxToolbox\\Downloads\\' + fileName;
  const lines: string[] = [];
  // ASCII source is safe in a single-quoted PowerShell literal. Retain the
  // previous Unicode-safe transport when a manifest contains non-ASCII code.
  // Avoiding nested base64 for common commands improves WSB compression.
  const command = (code: string, phase: string, timeout = 900): string => {
    const source = /^[\x09\x0a\x0d\x20-\x7e]*$/.test(code)
      ? psQuote(code)
      : '([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(' + psQuote(utf8Base64(code)) + ')))';
    return 'Invoke-BmsCommand -Code ' + source + ' -Phase ' + psQuote(phase) + ' -TimeoutSeconds ' + timeout;
  };

  // Run Microsoft's Sandbox bootstrap in the existing bounded worker, not
  // as a script downloaded from the live site. Ready requires a working CLI.
  if (app.id === 'winget') return command(wingetBootstrap, 'Installing WinGet', 900) + ' -ChildReportsProgress';

  // Scoop's upstream installer supports loading its functions without running.
  // Use the existing .NET extractor for its temporary ZIP directories: the
  // Windows Sandbox ARM64 image may not load Microsoft.PowerShell.Archive.
  if (app.id === 'scoop') {
    const bootstrap = String.raw`try {
  $env:SCOOP_NOINSTALL = 'true'
  . ${psQuote(downloadPath)} -ScoopDir (Join-Path $env:USERPROFILE 'scoop') -RunAsAdmin
  function Expand-ZipArchive {
    param([string]$path, [string]$to)
    Write-BmsState -Status 'INSTALLING' -Phase 'Extracting' -Force
    Expand-Zip -ZipPath $path -DestinationPath $to
  }
  Test-LanguageMode
  Write-BmsState -Status 'INSTALLING' -Phase 'Installing Scoop' -Force
  Install-Scoop | ForEach-Object { Write-BmsLog ([string]$_) }
  Write-BmsState -Status 'INSTALLING' -Phase 'Checking installation' -Force
  ${app.detection.value}
} catch {
  Write-BmsState -Status 'FAILED' -Message $_.Exception.Message -Force
  throw
}`;
    return 'Download-File -Url ' + psQuote(app.install.url) + ' -Output ' +
      psQuote(downloadPath) + ' -Description ' + psQuote(app.name) + '\n' +
      command(bootstrap, 'Installing Scoop', 900) + ' -ChildReportsProgress';
  }

  // Export the exact reviewed architecture-aware script with the Sandbox.
  // This prevents a saved runner from silently loading a different site version.
  if (app.id === 'google-chrome' && app.install.type === 'script') {
    // ASCII scripts can be embedded literally. This preserves the reviewed
    // source and UTF-8 BOM while allowing gzip to compress shared PowerShell
    // syntax instead of an opaque nested base64 payload.
    if (/^[\x09\x0a\x0d\x20-\x7e]*$/.test(chromeInstaller)) {
      lines.push('[IO.File]::WriteAllText(' + psQuote(downloadPath) +
        ', ' + psQuote(chromeInstaller) + ', [Text.Encoding]::UTF8)');
    } else {
      lines.push('[IO.File]::WriteAllBytes(' + psQuote(downloadPath) +
        ', [Convert]::FromBase64String(' + psQuote(utf8FileBase64(chromeInstaller)) + '))');
    }
  } else if (app.install.type === 'zip' && app.install.arm64Url && app.install.arm64FileName) {
    // Native ZIP selection at runtime; the same block is used for Retry.
    const armPath = 'C:\\SandboxToolbox\\Downloads\\' + app.install.arm64FileName;
    const extractTo = app.install.extractTo;
    if (!extractTo) throw new Error(app.id + ': zip install requires extractTo');
    const downloadAndExtract = (url: string, path: string) =>
      'Download-File -Url ' + psQuote(url) + ' -Output ' + psQuote(path) + ' -Description ' + psQuote(app.name) + '\n' +
      command('Expand-Zip -ZipPath ' + psQuote(path) + ' -DestinationPath ' + psQuote(extractTo), 'Extracting');
    lines.push("try { $osArch = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString() } catch { $osArch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE } }");
    lines.push("switch ($osArch.ToUpperInvariant()) {\n  'ARM64' {\n" + downloadAndExtract(app.install.arm64Url, armPath) + "\n  }\n  { $_ -in @('X64','AMD64') } {\n" + downloadAndExtract(app.install.url, downloadPath) + "\n  }\n  default { throw 'Unsupported native architecture for this archive.' }\n}");
  } else if (app.id === 'vcredist-x64') {
    // Skip downloading an already installed compatible v14 runtime.
    lines.push("$vc = Get-ItemProperty -LiteralPath 'HKLM:\\SOFTWARE\\Microsoft\\VisualStudio\\14.0\\VC\\Runtimes\\x64' -ErrorAction SilentlyContinue");
    lines.push("if (-not $vc -or $vc.Installed -ne 1 -or $vc.Major -lt 14) {");
    lines.push('Download-File -Url ' + psQuote(app.install.url) + ' -Output ' + psQuote(downloadPath) + ' -Description ' + psQuote(app.name));
    lines.push('Invoke-BmsProcess -FilePath ' + psQuote(downloadPath) + ' -Arguments ' + psQuote(app.install.silentArgs ?? '') + " -Phase 'Installing' -SuccessCodes @(0,3010,1638)");
    lines.push('}');
  } else {
    lines.push('Download-File -Url ' + psQuote(app.install.url) + ' -Output ' +
      psQuote(downloadPath) + ' -Description ' + psQuote(app.name));
  }

  switch (app.install.type) {
    case 'zip':
      if (!app.install.extractTo) throw new Error(app.id + ': zip install requires extractTo');
      if (app.install.arm64Url && app.install.arm64FileName) break;
      lines.push(command('Expand-Zip -ZipPath ' + psQuote(downloadPath) +
        ' -DestinationPath ' + psQuote(app.install.extractTo), 'Extracting'));
      break;
    case 'portable':
      if (!app.install.extractTo) throw new Error(app.id + ': portable install requires extractTo');
      lines.push(command('New-Item -Path ' + psQuote(app.install.extractTo) +
        ' -ItemType Directory -Force | Out-Null\nCopy-Item -LiteralPath ' +
        psQuote(downloadPath) + ' -Destination (Join-Path ' +
        psQuote(app.install.extractTo) + ' ' + psQuote(fileName) + ') -Force', 'Installing'));
      break;
    case 'exe':
      if (app.id === 'vcredist-x64') break;
      lines.push('Invoke-BmsProcess -FilePath ' + psQuote(downloadPath) +
        ' -Arguments ' + psQuote(app.install.silentArgs ?? '') + " -Phase 'Installing'");
      break;
    case 'msi':
      lines.push("Invoke-BmsProcess -FilePath 'msiexec.exe' -Arguments " +
        psQuote('/i "' + downloadPath + '" ' + (app.install.silentArgs ?? '/qn /norestart')) +
        " -Phase 'Installing'");
      break;
    case 'script':
      lines.push("Invoke-BmsProcess -FilePath 'powershell.exe' -Arguments " +
        psQuote('-NoLogo -NoProfile -ExecutionPolicy Bypass -File "' + downloadPath + '"') +
        " -Phase 'Installing'" + (app.id === 'google-chrome' ? ' -ChildReportsProgress -TimeoutSeconds 1500' : ''));
      break;
  }
  if (app.install.postInstall?.length) {
    lines.push(command(app.install.postInstall.join('\n'), 'Configuring'));
  }
  lines.push("Write-BmsState -Status 'INSTALLING' -Phase 'Checking installation' -Force");
  if (app.detection.type === 'file' || app.detection.type === 'registry') {
    lines.push('if (-not (Test-Path -LiteralPath ' + psQuote(app.detection.value) +
      ')) { throw ' + psQuote(app.name + ' was not detected after provisioning.') + ' }');
  } else {
    lines.push(command(app.detection.value, 'Checking installation', 60));
  }
  return lines.join('\n');
}

export function generateRetryScript(app: AppManifest): string {
  return "# Generated by Build My Sandbox - retry " + app.name + "\n" +
    "$ErrorActionPreference = 'Stop'\n" +
    "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12\n" +
    ". 'C:\\SandboxToolbox\\ProvisioningHelpers.ps1'\n" +
    'Invoke-BmsStep -Id ' + psQuote(app.id) + ' -Name ' + psQuote(app.name) + " -Action {\n" +
    generateInstallBlock(app) + '\n}\n';
}
