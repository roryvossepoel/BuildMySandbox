import type { AppManifest } from './types.js';
import { createConfigurationStore } from './configuration-store.js';

const appModules = import.meta.glob('../apps/*.json', { eager: true, import: 'default' }) as Record<string, AppManifest>;
export const appCatalog = new Map(Object.values(appModules).map((app) => [app.id, app]));

function browserStorage(): Pick<Storage, 'getItem' | 'setItem'> | undefined {
  try {
    const storage = globalThis.localStorage;
    if (document.documentElement.dataset.bmsVariant !== 'pro') return storage;
    // Keep an experimental Pro session from replacing Classic's saved setup.
    return {
      getItem: key => storage.getItem(key + '.pro'),
      setItem: (key, value) => storage.setItem(key + '.pro', value),
    };
  } catch { return undefined; }
}

// Every entry point imports this singleton; DOM controls never own configuration.
export const configurationStore = createConfigurationStore(appCatalog, browserStorage());
