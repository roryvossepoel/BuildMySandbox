import { MAX_CONFIGURATION_BYTES, serializeConfiguration } from './configuration.js';
import { configurationStore } from './configuration-state.js';

const isPro = document.documentElement.dataset.bmsVariant === 'pro';

function exportConfiguration() {
  const blob = new Blob([serializeConfiguration(configurationStore.getProfile())], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'build-my-sandbox-configuration.json';
  anchor.click();
  URL.revokeObjectURL(url);
  showConfigNotice('Configuration exported, including host sharing and optional fixes.');
}

function showConfigNotice(message: string, kind: 'success' | 'warning' = 'success') {
  document.querySelector('.wsb-config-notice')?.remove();
  const notice = document.createElement('div');
  notice.className = `wsb-config-notice ${kind}`;
  notice.setAttribute('role', kind === 'warning' ? 'alert' : 'status');
  notice.setAttribute('aria-live', kind === 'warning' ? 'assertive' : 'polite');
  notice.textContent = message;
  document.body.appendChild(notice);
  window.setTimeout(() => notice.remove(), kind === 'warning' ? 9000 : 5000);
}

function reportLoadedSetup(action: string, warnings: string[]) {
  const profile = configurationStore.getProfile();
  const hasSensitiveOptions = profile.features?.mapHostDownloads || profile.features?.dnsRecovery || profile.features?.disableSmartAppControl || profile.mappedFolders?.length;
  const review = hasSensitiveOptions ? ' Review the restored host sharing and optional fixes before launch.' : '';
  showConfigNotice(`${action}.${warnings.length ? ` ${warnings.join(' ')}` : ''}${review}`, warnings.length ? 'warning' : 'success');
}

async function importConfiguration(file: File) {
  try {
    if (file.size > MAX_CONFIGURATION_BYTES) throw new Error('Configuration files must be smaller than 1 MB.');
    const warnings = configurationStore.import(await file.text());
    document.querySelector('#builder-zone')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    reportLoadedSetup('Configuration imported', warnings);
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('[data-card-import]')?.focus({ preventScroll: true }));
  } catch (error) {
    showConfigNotice(error instanceof Error ? error.message : 'The configuration could not be imported.', 'warning');
  }
}

function restorePreviousSetup() {
  try {
    const warnings = configurationStore.restorePrevious();
    reportLoadedSetup('Previous setup restored', warnings);
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('[data-card-export]')?.focus({ preventScroll: true }));
  } catch (error) {
    showConfigNotice(error instanceof Error ? error.message : 'The previous setup could not be restored.', 'warning');
  }
}

function ensureImportInput() {
  let input = document.querySelector<HTMLInputElement>('#wsb-config-import');
  if (input) return input;
  input = document.createElement('input');
  input.id = 'wsb-config-import';
  input.type = 'file';
  input.accept = '.json,application/json';
  input.hidden = true;
  input.addEventListener('change', () => {
    const file = input?.files?.[0];
    if (file) void importConfiguration(file);
    if (input) input.value = '';
  });
  document.body.appendChild(input);
  return input;
}

function ensureAdvancedVisible() {
  if (document.querySelector('.advanced-drawer')) return;
  const advancedButton = document.querySelector<HTMLButtonElement>('[data-mode="advanced"]');
  if (!advancedButton) return;
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  advancedButton.click();
  window.scrollTo({ left: scrollX, top: scrollY, behavior: 'auto' });
}

function ensureConfigActions() {
  const buildCard = document.querySelector<HTMLElement>('.build-card');
  const bundleButton = document.querySelector<HTMLButtonElement>('#download-bundle');
  if (!buildCard || !bundleButton || buildCard.querySelector('.wsb-config-actions')) return;

  const wrapper = document.createElement('div');
  wrapper.className = 'wsb-config-actions';
  wrapper.innerHTML = `
    <div class="wsb-config-actions-heading">
      <strong>Save your setup</strong>
      <span>Keep building later or share it with someone else.</span>
    </div>
    <div class="wsb-config-actions-buttons">
      <button type="button" data-card-import>
        <span class="wsb-config-action-icon" aria-hidden="true"></span>
        <span class="wsb-config-action-copy"><strong>Import</strong><small>Load saved setup</small></span>
      </button>
      <button type="button" data-card-export>
        <span class="wsb-config-action-icon" aria-hidden="true"></span>
        <span class="wsb-config-action-copy"><strong>Export</strong><small>Save setup</small></span>
      </button>
    </div>
    <p class="wsb-local-save-note">${configurationStore.canSaveLocally() ? 'Changes are saved in this browser. A new visit starts empty; restore your last setup when you want it.' : 'Browser storage is unavailable. Use Export to keep your setup.'}</p>
    ${configurationStore.hasPreviousSetup() ? `<div class="wsb-restore-setup">
      <strong>A previous setup is available.</strong>
      <span>Restoring also reapplies its host sharing and optional fixes.</span>
      <button type="button" data-card-restore>Restore last setup</button>
    </div>` : ''}
  `;

  const bundleNote = buildCard.querySelector('.bundle-note');
  if (bundleNote) buildCard.insertBefore(wrapper, bundleNote);
  else bundleButton.insertAdjacentElement('afterend', wrapper);

  wrapper.querySelector<HTMLButtonElement>('[data-card-import]')?.addEventListener('click', () => ensureImportInput().click());
  wrapper.querySelector<HTMLButtonElement>('[data-card-export]')?.addEventListener('click', exportConfiguration);
  wrapper.querySelector<HTMLButtonElement>('[data-card-restore]')?.addEventListener('click', restorePreviousSetup);
}

function ensureToolRequestLink() {
  const toybox = document.querySelector<HTMLElement>('.toybox-card');
  const search = toybox?.querySelector<HTMLElement>('.toybox-search-wrap');
  if (!toybox || !search || toybox.querySelector('.wsb-tool-request')) return;

  const request = document.createElement('div');
  request.className = 'wsb-tool-request';
  request.innerHTML = `
    <span>Missing a tool?</span>
    <a href="https://github.com/roryvossepoel/build-my-sandbox/issues/new?template=tool-request.yml" target="_blank" rel="noreferrer">Request a tool ↗</a>
  `;
  search.insertAdjacentElement('afterend', request);
}

function ensureDependencyOnlyTools() {
  document.querySelector<HTMLElement>('[data-app-add="webview2"]')?.remove();
  const shelf = document.querySelector<HTMLElement>('.dependency-shelf');
  if (!shelf) return;
  if (!shelf.classList.contains('dependency-auto')) shelf.classList.add('dependency-auto');
  const label = shelf.querySelector<HTMLElement>('span:first-child');
  const nextLabel = isPro ? 'Required dependencies:' : '🧩 Added automatically because a selected tool needs it:';
  if (label && label.textContent !== nextLabel) label.textContent = nextLabel;
  shelf.querySelectorAll<HTMLElement>('.dependency-chip').forEach((chip) => {
    if (chip.getAttribute('title') !== 'Automatically included dependency') chip.setAttribute('title', 'Automatically included dependency');
  });
}

function enhanceProductShell() {
  ensureAdvancedVisible();
  ensureConfigActions();
  ensureToolRequestLink();
  ensureDependencyOnlyTools();

  const actions = document.querySelector<HTMLElement>('.topbar-actions');
  if (actions && !actions.querySelector('.wsb-product-nav')) {
    const existingGithub = actions.querySelector<HTMLAnchorElement>('.github-link');
    const nav = document.createElement('nav');
    nav.className = 'wsb-product-nav';
    nav.setAttribute('aria-label', 'Product navigation');
    nav.innerHTML = `
      ${isPro ? '<a href="/">Classic</a>' : ''}
      <a href="${isPro ? '/faq.html' : './faq.html'}">FAQ</a>
      <a class="wsb-github-icon" href="https://github.com/roryvossepoel/build-my-sandbox" target="_blank" rel="noreferrer" aria-label="Build My Sandbox on GitHub" title="GitHub">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 .7a11.5 11.5 0 0 0-3.64 22.41c.58.11.79-.25.79-.56v-2.22c-3.24.7-3.92-1.38-3.92-1.38-.53-1.35-1.3-1.71-1.3-1.71-1.06-.72.08-.71.08-.71 1.17.08 1.79 1.2 1.79 1.2 1.04 1.79 2.73 1.27 3.4.97.1-.75.41-1.27.74-1.56-2.59-.29-5.31-1.29-5.31-5.75 0-1.27.45-2.31 1.2-3.12-.12-.3-.52-1.48.11-3.08 0 0 .98-.31 3.16 1.19A10.9 10.9 0 0 1 12 6c.98 0 1.96.13 2.88.38 2.18-1.5 3.16-1.19 3.16-1.19.63 1.6.23 2.78.11 3.08.75.81 1.2 1.85 1.2 3.12 0 4.47-2.73 5.45-5.33 5.74.42.36.79 1.08.79 2.18v3.24c0 .31.21.68.8.56A11.5 11.5 0 0 0 12 .7Z"/></svg>
      </a>
    `;
    if (existingGithub) existingGithub.hidden = true;
    actions.appendChild(nav);
  }
}

enhanceProductShell();
ensureImportInput();

const appRoot = document.querySelector('#app');
if (appRoot) new MutationObserver(() => enhanceProductShell()).observe(appRoot, { childList: true });
