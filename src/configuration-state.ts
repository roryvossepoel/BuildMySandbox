import type { AppManifest } from './types.js';
import { createConfigurationStore } from './configuration-store.js';

const appModules = import.meta.glob('../apps/*.json', { eager: true, import: 'default' }) as Record<string, AppManifest>;
export const appCatalog = new Map(Object.values(appModules).map((app) => [app.id, app]));

function browserStorage(): Storage | undefined {
  try { return globalThis.localStorage; }
  catch { return undefined; }
}

// Every entry point imports this singleton; DOM controls never own configuration.
export const configurationStore = createConfigurationStore(appCatalog, browserStorage());
