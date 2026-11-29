import type { SandboxProfile } from './types.js';
import { createDefaultProfile, parseConfiguration, serializeConfiguration, type ConfigurationCatalog } from './configuration.js';

export const SAVED_CONFIGURATION_KEY = 'bms.configuration.v2';
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;
type Listener = (profile: SandboxProfile) => void;

export function createConfigurationStore(catalog: ConfigurationCatalog, storage?: StorageLike) {
  let profile = createDefaultProfile();
  const listeners = new Set<Listener>();
  let previousSetup: string | null = null;
  let storageAvailable = Boolean(storage);
  try { previousSetup = storage?.getItem(SAVED_CONFIGURATION_KEY) ?? null; }
  catch { storageAvailable = false; }

  function publish(next: SandboxProfile) {
    profile = structuredClone(next);
    try {
      if (storageAvailable) storage!.setItem(SAVED_CONFIGURATION_KEY, serializeConfiguration(profile));
    } catch { storageAvailable = false; }
    for (const listener of listeners) listener(structuredClone(profile));
  }

  return {
    getProfile: () => structuredClone(profile),
    hasPreviousSetup: () => previousSetup !== null,
    canSaveLocally: () => storageAvailable,
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    replaceProfile(next: SandboxProfile) {
      const imported = parseConfiguration({ version: 2, profile: next }, catalog);
      publish(imported.profile);
      return imported.warnings;
    },
    update(change: (draft: SandboxProfile) => void) {
      const draft = structuredClone(profile);
      change(draft);
      const imported = parseConfiguration({ version: 2, profile: draft }, catalog);
      publish(imported.profile);
    },
    import(input: unknown) {
      const imported = parseConfiguration(input, catalog);
      publish(imported.profile);
      return imported.warnings;
    },
    restorePrevious() {
      if (previousSetup === null) throw new Error('No previous setup is saved in this browser.');
      const imported = parseConfiguration(previousSetup, catalog);
      previousSetup = null;
      publish(imported.profile);
      return imported.warnings;
    },
  };
}
