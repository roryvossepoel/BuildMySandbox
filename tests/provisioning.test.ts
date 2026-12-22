import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { AppManifest } from '../src/types.js';
import { generateRunner, generateProvisioningArtifacts } from '../src/generator/runner.js';
import { resolveAppDependencies } from '../src/generator/dependencies.js';
import { generateInstallBlock } from '../src/generator/provisioning-install.js';

const app = (id: string): AppManifest =>
  JSON.parse(readFileSync(path.join(process.cwd(), 'apps', id + '.json'), 'utf8'));

function actionsFromUi(ui: string): Record<string, unknown[]> {
  const match = ui.match(/^\$ActionJson = '((?:[^']|'')*)'$/m);
  assert.ok(match, 'UI exposes its explicit action data');
  return JSON.parse(match[1].replaceAll("''", "'"));
}

test('single-action tools and dependency-only runtimes keep their action data and PS5.1 arrays', () => {
  const selected = [app('cmtrace-open'), app('webview2')];
  const artifacts = generateProvisioningArtifacts(selected);
  const actions = actionsFromUi(artifacts.ui);
  assert.equal(actions['CMTrace Open'].length, 1);
  assert.deepEqual(actions['Microsoft Edge WebView2 Runtime'], []);
  assert.match(artifacts.ui, /\$WebView2Apps = @\{\n  'CMTrace Open' = 'x64'\n\}/);
  assert.match(artifacts.ui, /Start-BmsWebView2App -FilePath \$target -Arguments \$args -ClientArchitecture \$WebView2Architecture/);
  assert.match(artifacts.ui, /Invoke-ToolAction \$selectedAction \$clientArchitecture/);
  assert.match(artifacts.ui, /\$actions = @\(\$ActionMap\[\[string\]\$name\] \| Where-Object/);
  assert.match(artifacts.ui, /if \(\$row.HasActions\) \{ \$row.Actions.Visibility = 'Visible' \}/);
  assert.match(artifacts.ui, /if \(\$ActionMap.ContainsKey\(\[string\]\$name\)\)/);
  assert.equal((artifacts.runner.match(/^New-Shortcut -Path /gm) ?? []).length, 2);
  assert.doesNotMatch(artifacts.runner, /Launchers\\CMTrace|Programs\\Build My Sandbox\\CMTrace/);
});

test('WinRust verifies the staged launcher and only offers Open setup', () => {
  const tool = app('winrust');
  const { ui, retryScripts, runner } = generateProvisioningArtifacts([tool]);
  const retry = retryScripts.winrust;
  const target = 'C:\\SandboxToolbox\\Tools\\WinRust\\WinRust.exe';
  assert.equal(tool.install.type, 'portable');
  assert.deepEqual(tool.detection, { type: 'file', value: target });
  assert.deepEqual(tool.architectures, ['x64']);
  assert.equal(tool.ui?.recommended, false);
  assert.ok(runner.includes("& 'C:\\SandboxToolbox\\Retry\\winrust.ps1'"));
  assert.ok(retry.includes(tool.install.url));
  assert.ok(retry.includes("$launcher = ''" + target + "''"));
  assert.match(retry, /\$expected = ''[a-f0-9]{64}''/i);
  const copy = retry.indexOf('Copy-Item');
  const check = retry.indexOf('Get-FileHash -LiteralPath $launcher -Algorithm SHA256');
  const detect = retry.indexOf('Test-Path -LiteralPath');
  assert.ok(copy >= 0 && copy < check && check < detect);
  assert.match(retry, /\.Hash -ne \$expected\) \{\s+throw ''WinRust SHA-256 mismatch/);
  assert.match(retry, /catch \{\s+Remove-Item -LiteralPath \$launcher[\s\S]*?Write-BmsState -Status ''FAILED''[^\n]*\n\s+throw/);
  assert.doesNotMatch(retry, /Start-Process|Invoke-BmsProcess|--yes|try 15/i);
  const actions = actionsFromUi(ui).WinRust;
  assert.deepEqual(actions, [
    { name: 'WinRust setup', type: 'app', path: target, elevated: true, uiLabel: 'Open setup' },
  ]);
});

test('PowerShell SYSTEM and PsExec actions survive dependency resolution and generation', () => {
  const catalog = new Map(['powershell7', 'pstools'].map(id => [id, app(id)]));
  const ids = resolveAppDependencies(['powershell7', 'pstools'], catalog);
  const selected = ids.map(id => catalog.get(id)!);
  const actions = actionsFromUi(generateProvisioningArtifacts(selected).ui);
  const systemAction = actions['PowerShell 7'].find((value: any) => value.uiLabel === 'PowerShell 7 as SYSTEM') as any;
  assert.ok(systemAction);
  assert.match(systemAction.command, /PsExec64\.exe$/);
  assert.match(systemAction.arguments, /-s -i .*pwsh\.exe/);
  assert.equal(systemAction.elevated, true);
  assert.equal(actions.PsExec.length, 2);
});

test('quoted and Unicode display names remain intact in UI and embedded script files', () => {
  const custom = { ...app('cmtrace-open'), name: "O'Connor | Café", actions: [{ name: "Café ‘demo’ O'Brien", type: 'app' as const, path: "C:\\Tools\\Café O'Brien.exe" }] };
  const artifacts = generateProvisioningArtifacts([custom]);
  assert.deepEqual(actionsFromUi(artifacts.ui)[custom.name], custom.actions);
  assert.match(artifacts.ui, /O''Connor \| Café/);
  assert.ok(artifacts.runner.includes("[IO.File]::WriteAllText($UiScript, '"));
  assert.ok(artifacts.runner.includes("O''''Connor | Café"));
  assert.match(artifacts.runner, /, \[Text.Encoding\]::UTF8\)/);
});

test('exported feature flags drive bounded fixes after the Toolbox starts', () => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('hidden browser state'); } });
  try {
    const none = generateRunner([]);
    assert.doesNotMatch(none, /Invoke-BmsStep -Id 'fix-dns-recovery'/);
    assert.doesNotMatch(none, /Invoke-BmsStep -Id 'fix-app-control'/);
    const enabled = generateRunner([], { dnsRecovery: true, disableSmartAppControl: true });
    const uiStart = enabled.indexOf("Start-Process -FilePath 'powershell.exe' -ArgumentList $toolboxArgs");
    assert.ok(uiStart > 0);
    assert.ok(enabled.indexOf("Invoke-BmsStep -Id 'fix-dns-recovery'") > uiStart);
    assert.ok(enabled.indexOf("Invoke-BmsStep -Id 'fix-app-control'") > uiStart);
    assert.match(enabled, /\$deadline = \[DateTime\]::UtcNow.AddSeconds\(30\)/);
  } finally {
    if (prior) Object.defineProperty(globalThis, 'localStorage', prior);
    else delete (globalThis as any).localStorage;
  }
});

test('the original website icon is bundled unchanged before shortcuts and UI', () => {
  const runner = generateRunner([app('google-chrome')], { dnsRecovery: true });
  const icon = runner.match(/\[IO.File\]::WriteAllBytes\(\$IconPath, \[Convert\]::FromBase64String\('([^']+)'\)\)/);
  assert.ok(icon, 'The runner must materialize its own icon');
  assert.deepEqual(Buffer.from(icon[1], 'base64'), readFileSync('public/favicon.ico'),
    'Preserve the original website icon byte for byte');
  const iconWrite = runner.indexOf(icon[0]);
  assert.ok(iconWrite < runner.indexOf('New-Shortcut -Path'));
  assert.ok(iconWrite < runner.indexOf("Start-Process -FilePath 'powershell.exe' -ArgumentList $toolboxArgs"));
  assert.doesNotMatch(runner, /https:\/\/buildmysandbox\.com\/favicon\.ico/);
});

test('first attempts and retries share deadlines, process locks and the bundled Chrome source', () => {
  const selected = [app('google-chrome'), app('firefox'), app('vscode')];
  const artifacts = generateProvisioningArtifacts(selected);
  assert.deepEqual(Object.keys(artifacts.retryScripts).sort(), selected.map(value => value.id).sort());
  for (const item of selected) {
    const retry = artifacts.retryScripts[item.id];
    assert.match(retry, /\. 'C:\\SandboxToolbox\\ProvisioningHelpers\.ps1'/);
    assert.ok(retry.includes('Invoke-BmsStep -Id \'' + item.id + '\''));
    assert.doesNotMatch(retry, /function Download-File|Start-Process .* -Wait/);
  }
  assert.match(artifacts.helpers, /ConnectTimeoutSeconds = 30/);
  assert.match(artifacts.helpers, /StallTimeoutSeconds = 60/);
  assert.match(artifacts.helpers, /TotalTimeoutSeconds = 900/);
  assert.match(artifacts.helpers, /WaitForExit\(500\)/);
  assert.match(artifacts.helpers, /\[IO.FileShare\]::None/);
  assert.match(artifacts.helpers, /StartTicks/);
  assert.doesNotMatch(artifacts.helpers, /Stop-Process|taskkill|\.Kill\(/);
  assert.match(artifacts.ui, /if \(\$total -gt 0\)/);
  assert.match(artifacts.ui, /MB received/);
  const chromeRetry = artifacts.retryScripts['google-chrome'];
  assert.doesNotMatch(chromeRetry, /Download-File -Url 'https:\/\/buildmysandbox\.com\/installers/);
  const literal = chromeRetry.match(/WriteAllText\('[^']+install-google-chrome\.ps1', '((?:[^']|'')*)', \[Text.Encoding\]::UTF8\)/);
  const encoded = chromeRetry.match(/WriteAllBytes\('[^']+install-google-chrome\.ps1', \[Convert\]::FromBase64String\('([^']+)'\)\)/);
  const reviewedSource = readFileSync(path.join(process.cwd(), 'public/installers/install-google-chrome.ps1'), 'utf8');
  if (/^[\x09\x0a\x0d\x20-\x7e]*$/.test(reviewedSource)) {
    assert.ok(literal, 'ASCII installer source should use the more compact literal transport');
    assert.equal(literal[1].replaceAll("''", "'"), reviewedSource);
  } else {
    assert.ok(encoded, 'Non-ASCII installer source must retain its Unicode-safe transport');
    assert.equal(Buffer.from(encoded[1], 'base64').toString('utf8').replace(/^\uFEFF/, ''), reviewedSource);
  }
});

test('WebView2 first attempts and retries share one bundled native installer', () => {
  const runtime = app('webview2');
  const artifacts = generateProvisioningArtifacts([runtime]);
  assert.equal(generateInstallBlock(runtime), 'Invoke-BmsWebView2Install');
  assert.ok(artifacts.runner.includes("& 'C:\\SandboxToolbox\\Retry\\webview2.ps1'"));
  assert.ok(artifacts.retryScripts.webview2.includes('-Action {\nInvoke-BmsWebView2Install\n}'));
  assert.match(artifacts.helpers, /function Invoke-BmsWebView2Install/);
  assert.ok(artifacts.helpers.includes(runtime.install.url), 'Catalog and installer use the same reviewed x64 source');
  assert.doesNotMatch(artifacts.runner + artifacts.helpers + artifacts.retryScripts.webview2, /LinkId=2124703/);
  assert.doesNotMatch(generateProvisioningArtifacts([app('firefox')]).helpers, /function Invoke-BmsWebView2Install/);
});
