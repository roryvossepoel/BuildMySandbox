import { expect, test, type Locator } from '@playwright/test';

const repo = 'https://github.com/roryvossepoel/BuildMySandbox';

test('GitHub links keep their destinations after a build changes and on supporting pages', async ({ page }) => {
  const request = page.getByRole('link', { name: /Request a tool/ });
  const license = page.getByRole('link', { name: 'MIT licensed' });
  const requestUrl = `${repo}/issues/new?template=tool-request.yml`;
  const licenseUrl = `${repo}/blob/main/LICENSE`;

  await page.goto('/');
  await expect(request).toHaveAttribute('href', requestUrl);
  await expect(license).toHaveAttribute('href', licenseUrl);
  await page.locator('[data-app-add="7zip"]').click();
  await expect(page.locator('[data-app-remove="7zip"]')).toBeVisible();
  await expect(request).toHaveAttribute('href', requestUrl);
  await expect(license).toHaveAttribute('href', licenseUrl);

  await page.goto('/faq.html');
  await expect(request).toHaveAttribute('href', requestUrl);
  await expect(license).toHaveAttribute('href', licenseUrl);
  await page.goto('/changelog.html');
  await expect(license).toHaveAttribute('href', licenseUrl);
});

for (const width of [360, 390]) {
  test(`long Toy Box names clear both controls at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    for (const id of ['installedpackagesview', 'registrychangesview']) {
      const card = page.locator('.bms-tool-card-shell').filter({ has: page.locator(`[data-app-add="${id}"]`) });
      await expect(card.locator('.bms-tool-info')).toBeVisible();
      await expect(card.locator('.toy-add')).toBeVisible();
      const overlaps = await card.evaluate((element) => {
        // Measure the rendered text on each line, not the width of its grid cell.
        const range = document.createRange();
        range.selectNodeContents(element.querySelector('.toy-copy strong')!);
        const lines = [...range.getClientRects()];
        return [...element.querySelectorAll('.bms-tool-info, .toy-add')].filter((control) => {
          const box = control.getBoundingClientRect();
          return lines.some(line => line.right > box.left + 0.5 && line.left < box.right - 0.5
            && line.bottom > box.top + 0.5 && line.top < box.bottom - 0.5);
        }).map(control => control.className);
      });
      expect(overlaps, id).toEqual([]);
    }
  });
}

async function expectFontSize(elements: Locator, minimum: number) {
  await expect(elements.first()).toBeVisible();
  const sizes = await elements.evaluateAll(nodes => nodes.map(node => parseFloat(getComputedStyle(node).fontSize)));
  expect(Math.min(...sizes), elements.toString()).toBeGreaterThanOrEqual(minimum - 0.01);
}

test('narrow pages fit without horizontal scrolling and keep readable text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const path of ['/', '/faq.html', '/changelog.html']) {
    await page.goto(path);
    if (path === '/') {
      await expectFontSize(page.locator('.toy-copy strong'), 15);
      await expectFontSize(page.locator('.toy-copy small'), 14);
      await expectFontSize(page.locator('.quick-card strong'), 15);
      await expectFontSize(page.locator('.quick-card small'), 14);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(1);
    if (path === '/') {
      await page.getByRole('button', { name: 'Show details for 7-Zip' }).click();
      const dialog = page.getByRole('dialog');
      await expectFontSize(dialog.locator('.bms-tool-meta-grid span'), 13);
      await expectFontSize(dialog.locator('.bms-tool-meta-grid strong'), 15);
    } else {
      await expectFontSize(page.locator(path === '/faq.html' ? '.faq-card p:not([class])' : '.change-items span'), 16);
    }
  }
});

test('the build summary counts selected tools separately from automatic dependencies', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-app-add="cmtrace-open"]').click();
  const stats = page.locator('.build-stats > div');
  await expect(stats.filter({ hasText: 'Tools' }).locator('strong')).toHaveText('1');
  await expect(stats.filter({ hasText: 'Dependencies' }).locator('strong')).toHaveText('1');
  await expect(page.locator('.dependency-chip')).toHaveText('Microsoft Edge WebView2 Runtime');
});
