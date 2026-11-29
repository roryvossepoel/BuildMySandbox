import { defineConfig } from 'vite';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const chromeInstallerId = 'virtual:bms-chrome-installer';

export default defineConfig({
  base: '/',
  plugins: [{
    name: 'bms-chrome-installer',
    resolveId(id) {
      if (id === chromeInstallerId) return '\0' + chromeInstallerId;
    },
    async load(id) {
      if (id !== '\0' + chromeInstallerId) return;
      const source = new URL('./public/installers/install-google-chrome.ps1', import.meta.url);
      this.addWatchFile(fileURLToPath(source));
      return `export default ${JSON.stringify(await readFile(source, 'utf8'))};`;
    },
  }],
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        faq: 'faq.html',
        learn: 'learn.html',
        changelog: 'changelog.html',
      },
    },
  },
});
