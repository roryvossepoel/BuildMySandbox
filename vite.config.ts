import { defineConfig } from 'vite';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const chromeInstallerId = 'virtual:bms-chrome-installer';
const toolboxIconId = 'virtual:bms-toolbox-icon';

export default defineConfig({
  base: '/',
  plugins: [{
    name: 'bms-provisioning-assets',
    resolveId(id) {
      if (id === chromeInstallerId || id === toolboxIconId) return '\0' + id;
    },
    async load(id) {
      if (id !== '\0' + chromeInstallerId && id !== '\0' + toolboxIconId) return;
      const isIcon = id === '\0' + toolboxIconId;
      const source = new URL(isIcon ? './public/favicon.ico' : './public/installers/install-google-chrome.ps1', import.meta.url);
      this.addWatchFile(fileURLToPath(source));
      return `export default ${JSON.stringify((await readFile(source)).toString(isIcon ? 'base64' : 'utf8'))};`;
    },
  }],
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        pro: 'pro/index.html',
        faq: 'faq.html',
        learn: 'learn.html',
        changelog: 'changelog.html',
      },
    },
  },
});
