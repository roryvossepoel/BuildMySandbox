import { test, expect, type Page, type Download } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';

async function downloadedBytes(download: Download): Promise<Buffer> {
  const file = await download.path();
  if (!file) throw new Error('Expected a local browser download.');
  return readFile(file);
}

async function exportSetup(page: Page) {
  const download = page.waitForEvent('download');
  await page.locator('[data-card-export]').click();
  return JSON.parse((await downloadedBytes(await download)).toString('utf8'));
}

async function importSetup(page: Page, setup: unknown) {
  await page.locator('#wsb-config-import').setInputFiles({
    name: 'configuration.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(setup)),
  });
}

async function toggle(page: Page, selector: string, checked: boolean) {
  const input = page.locator(selector);
  if (await input.isChecked() !== checked) await input.locator('..').click();
  await expect(input).toBeChecked({ checked });
}

test('export, bundle, import and explicit restore preserve the complete setup', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-app-remove]')).toHaveCount(0);
  for (const id of ['google-chrome', 'vscode', 'cmtrace-open', 'powershell7', 'pstools']) {
    await page.locator(`[data-app-add="${id}"]`).click();
  }
  await page.locator('#memory').selectOption('6144');
  for (const key of ['clipboard', 'vGpu', 'audioInput', 'videoInput', 'printerRedirection', 'protectedClient']) {
    await toggle(page, `[data-setting="${key}"]`, true);
  }
  for (const key of ['mapHostDownloads', 'hostDownloadsWrite', 'dnsRecovery', 'disableSmartAppControl']) {
    await toggle(page, `[data-bms-option="${key}"]`, true);
  }
  const exported = await exportSetup(page);
  expect(exported.version).toBe(2);
  expect(exported.profile.apps).toEqual(['google-chrome', 'vscode', 'cmtrace-open', 'powershell7', 'pstools']);
  expect(exported.profile.sandbox.memoryMB).toBe(6144);
  expect(exported.profile.features).toMatchObject({ mapHostDownloads: true, hostDownloadsWrite: true, dnsRecovery: true, disableSmartAppControl: true });

  const bundleDownload = page.waitForEvent('download');
  await page.locator('#download-bundle').click();
  const bundle = await JSZip.loadAsync(await downloadedBytes(await bundleDownload));
  const bundled = JSON.parse(await bundle.file('configuration.json')!.async('string'));
  expect(bundled).toEqual(exported);
  const wsb = await Object.values(bundle.files).find((file) => file.name.endsWith('.wsb'))!.async('string');
  for (const tag of ['AudioInput', 'VideoInput', 'PrinterRedirection', 'ProtectedClient', 'vGPU']) {
    expect(wsb).toContain(`<${tag}>Enable</${tag}>`);
  }
  expect(wsb).toContain('<ReadOnly>false</ReadOnly>');
  expect(wsb).toContain('Downloads\\Host Downloads');

  await page.reload();
  await expect(page.locator('[data-app-remove]')).toHaveCount(0);
  await expect(page.locator('[data-bms-option="mapHostDownloads"]')).not.toBeChecked();
  await expect(page.locator('[data-bms-option="disableSmartAppControl"]')).not.toBeChecked();
  await page.locator('[data-card-restore]').click();
  expect(await exportSetup(page)).toEqual(exported);

  await page.reload();
  await importSetup(page, exported);
  await expect(page.locator('[data-app-remove]')).toHaveCount(5);
  expect(await exportSetup(page)).toEqual(exported);
  await page.reload();
  await importSetup(page, bundled);
  await expect(page.locator('[data-app-remove]')).toHaveCount(5);
  expect(await exportSetup(page)).toEqual(exported);
});

test('legacy imports remain usable and invalid imports preserve the current setup', async ({ page }) => {
  await page.goto('/');
  await importSetup(page, { version: 1, exportedAt: '2026-09-11T12:00:00Z', apps: ['vscode'], sandbox: { memoryMB: 6144, clipboard: true, networking: true } });
  await expect(page.locator('[data-app-remove="vscode"]')).toBeVisible();
  const before = await exportSetup(page);
  await importSetup(page, { version: 2, profile: { ...before.profile, sandbox: { ...before.profile.sandbox, networking: false } } });
  await expect(page.getByRole('alert')).toContainText('disables networking');
  expect(await exportSetup(page)).toEqual(before);

  const oldBundle = { ...before.profile, name: 'Old bundle profile', mappedFolders: [{ hostFolder: 'D:\\Read only & samples', sandboxFolder: 'C:\\Samples', readOnly: true }] };
  await importSetup(page, oldBundle);
  await expect(page.locator('.sandbox-name strong')).toHaveText('Old bundle profile');
  expect((await exportSetup(page)).profile.mappedFolders).toEqual(oldBundle.mappedFolders);
});

test('search, scroll and keyboard focus survive builder actions and tool dialogs', async ({ page }) => {
  await page.goto('/');
  const search = page.locator('#tool-search');
  await search.fill('power');
  const powerShell = page.locator('[data-app-add="powershell7"]');
  await powerShell.click();
  await expect(search).toHaveValue('power');
  await expect(powerShell).toBeFocused();
  await page.locator('#memory').focus();
  await page.locator('#memory').selectOption('6144');
  await expect(search).toHaveValue('power');
  await expect(page.locator('#memory')).toBeFocused();
  await search.fill('');

  const scroller = page.locator('.toybox-categories');
  const bottomTool = page.locator('[data-app-add="vscode"]');
  await bottomTool.scrollIntoViewIfNeeded();
  // Playwright may scroll the target into view again during click actionability.
  // Measure at the capture phase of the actual click, before the app rerenders.
  await bottomTool.evaluate((element) => {
    element.addEventListener('click', () => {
      const list = element.closest('.toybox-categories');
      if (!list) throw new Error('Toy Box scroller not found');
      document.documentElement.dataset.bmsTestScrollTop = String(list.scrollTop);
    }, { capture: true, once: true });
  });
  await bottomTool.click();
  const measured = await page.locator('html').getAttribute('data-bms-test-scroll-top');
  expect(measured).not.toBeNull();
  const scrollTop = Number(measured);
  expect(scrollTop).toBeGreaterThan(0);
  await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBeCloseTo(scrollTop, 0);
  await toggle(page, '[data-bms-option="mapHostDownloads"]', true);
  await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBeCloseTo(scrollTop, 0);

  const info = page.getByRole('button', { name: 'Show details for Visual Studio Code' });
  await info.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Current release at download time');
  await expect(page.locator('#app')).toHaveAttribute('inert', '');
  const close = dialog.getByRole('button', { name: 'Close tool details' });
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('link', { name: 'View manifest' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(info).toBeFocused();
  await expect(page.locator('#app')).not.toHaveAttribute('inert', '');
  await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBeCloseTo(scrollTop, 0);
});

test('new details and save controls fit ultrawide and narrow layouts', async ({ page }) => {
  const manifest = JSON.parse(await readFile(new URL('../../apps/powershell7.json', import.meta.url), 'utf8'));
  expect(manifest.packageMetadata.versionPolicy).toBe('pinned');
  expect(manifest.packageMetadata.version).toMatch(/^\d+\.\d+\.\d+$/);
  for (const width of [2560, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/');
    await expect(page.locator('[data-card-export]')).toBeAttached();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: 'Show details for PowerShell 7' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(`Pinned · ${manifest.packageMetadata.version}`);
    await expect(dialog).toContainText('LTS');
    const bounds = await dialog.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
  }
});

test('packaging additions appear alphabetically and runtimes stay dependency-only', async ({ page }) => {
  await page.goto('/');
  const list = page.locator('.toybox-categories [data-app-add]');
  const names = await list.locator('.toy-copy strong').allTextContents();
  expect(names).toEqual([...names].sort((a,b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })));
  await expect(page.locator('[data-app-add="vcredist-x64"]')).toHaveCount(0);
  await expect(page.locator('[data-app-add="webview2"]')).toHaveCount(0);
  for (const id of ['installedappview','installedpackagesview','lessmsi','dependencies','winmerge','registrychangesview','hashmyfiles']) {
    await expect(page.locator('[data-app-add="' + id + '"]')).toHaveCount(1);
  }
  await page.locator('#tool-search').fill('dependencies');
  await page.locator('[data-app-add="dependencies"]').click();
  await expect(page.locator('.dependency-shelf')).toContainText('Microsoft Visual C++ Runtime (x64)');
  await expect(page.locator('[data-app-remove="dependencies"]')).toHaveCount(1);
  await expect(page.locator('[data-app-remove="vcredist-x64"]')).toHaveCount(0);
});

test('WinRust offers only setup and keeps both fixes optional', async ({ page }) => {
  await page.goto('/');
  await page.locator('#tool-search').fill('winrust');
  await page.locator('[data-app-add="winrust"]').click();
  await expect(page.locator('[data-app-remove="winrust"]')).toHaveCount(1);
  for (const key of ['dnsRecovery', 'disableSmartAppControl']) {
    const selector = `[data-bms-option="${key}"]`;
    await expect(page.locator(selector)).not.toBeChecked();
    await toggle(page, selector, true);
  }
  const download = page.waitForEvent('download');
  await page.locator('#download-bundle').click();
  const bundle = await JSZip.loadAsync(await downloadedBytes(await download));
  const runner = await bundle.file('runner.ps1')!.async('string');
  expect(runner).toContain("Invoke-BmsStep -Id 'fix-dns-recovery'");
  expect(runner).toContain("Invoke-BmsStep -Id 'fix-app-control'");
  expect(runner).toContain('WinRust.exe');
  expect(runner).toContain('"uiLabel":"Open setup"');
  expect(runner).not.toContain('Try 15 min');
});

test('seven new portable tools are selectable and the 20-tool limit remains in place', async ({ page }) => {
  await page.goto('/');
  const ids = ['detect-it-easy','windirstat','regscanner','fulleventlogview','taskschedulerview','autoruns','everything'];
  for (const id of ids) await expect(page.locator('[data-app-add="' + id + '"]')).toHaveCount(1);
  await page.locator('#tool-search').fill('everything');
  await page.locator('[data-app-add="everything"]').click();
  await expect(page.locator('[data-app-remove="everything"]')).toHaveCount(1);
  await expect(page.locator('.bms-tool-limit-status')).toContainText('1 / 20 tools');
  const download = page.waitForEvent('download');
  await page.locator('#download-wsb').click();
  const xml = (await downloadedBytes(await download)).toString('utf8');
  expect(xml).toContain('<LogonCommand>');
});
