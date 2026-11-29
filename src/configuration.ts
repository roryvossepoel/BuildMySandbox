import type { AppManifest, SandboxProfile } from './types.js';
import defaultProfile from '../profiles/sandbox-elite.json';

export const CONFIGURATION_VERSION = 2;
export const MAX_SELECTED_TOOLS = 20;
export const MAX_CONFIGURATION_BYTES = 1_000_000;
export const SANDBOX_BOOLEAN_KEYS = ['networking', 'clipboard', 'vGpu', 'audioInput', 'videoInput', 'printerRedirection', 'protectedClient'] as const;
export const FEATURE_KEYS = ['toolbox', 'hideBootstrapConsole', 'desktopShortcuts', 'systemShortcuts', 'edgeManagedFavorites', 'hideEdgeFirstRun', 'customWallpaper', 'mapHostDownloads', 'hostDownloadsWrite', 'dnsRecovery', 'disableSmartAppControl'] as const;

export interface SandboxConfiguration {
  version: typeof CONFIGURATION_VERSION;
  profile: SandboxProfile;
}

export type ConfigurationCatalog = ReadonlyMap<string, Pick<AppManifest, 'ui'>>;
export interface ImportedConfiguration {
  profile: SandboxProfile;
  warnings: string[];
}

/** A new page always starts empty. A saved setup is restored only on request. */
export function createDefaultProfile(): SandboxProfile {
  return {
    id: defaultProfile.id,
    name: defaultProfile.name,
    description: defaultProfile.description,
    sandbox: { ...defaultProfile.sandbox },
    features: {
      ...defaultProfile.features,
      mapHostDownloads: false,
      hostDownloadsWrite: false,
      dnsRecovery: false,
      disableSmartAppControl: false,
    },
    apps: [],
    mappedFolders: [],
  };
}

function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} must be an object.`);
  return value as Record<string, unknown>;
}

function knownKeys(value: Record<string, unknown>, allowed: readonly string[], label: string) {
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unknown.length) throw new Error(`${label} contains unsupported fields: ${unknown.join(', ')}.`);
}

function string(value: unknown, label: string, maximum = 300): string {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum || /[\u0000-\u001f]/.test(value)) {
    throw new Error(`${label} must be a non-empty text value of at most ${maximum} characters.`);
  }
  return value;
}

function boolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`${label} must be true or false.`);
  return value;
}

function absoluteWindowsPath(value: unknown, label: string, allowEnvironment = false): string {
  const path = string(value, label, 32767);
  const absolute = /^[a-z]:\\/i.test(path) || /^\\\\[^\\]+\\[^\\]+/.test(path);
  const environment = allowEnvironment && /^%[a-z_][a-z0-9_]*%(?:\\|$)/i.test(path);
  if (!absolute && !environment) throw new Error(`${label} must be an absolute Windows path${allowEnvironment ? ' or start with an environment variable' : ''}.`);
  return path;
}

function validateProfile(value: unknown, catalog: ConfigurationCatalog, legacyExport: boolean): ImportedConfiguration {
  const source = object(value, 'Configuration profile');
  knownKeys(source, ['$schema', 'id', 'name', 'description', 'sandbox', 'features', 'apps', 'mappedFolders'], 'Configuration profile');
  const profile = createDefaultProfile();
  const warnings: string[] = [];

  if (!legacyExport || source.id !== undefined) profile.id = string(source.id, 'Profile id', 100);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(profile.id)) throw new Error('Profile id must contain lowercase letters, numbers or hyphens.');
  if (!legacyExport || source.name !== undefined) profile.name = string(source.name, 'Profile name');
  if (source.description !== undefined) {
    if (typeof source.description !== 'string' || source.description.length > 2000 || /[\u0000-\u001f]/.test(source.description)) {
      throw new Error('Profile description must be text of at most 2000 characters.');
    }
    profile.description = source.description;
  }

  const sandbox = object(source.sandbox, 'Sandbox settings');
  knownKeys(sandbox, ['memoryMB', ...SANDBOX_BOOLEAN_KEYS], 'Sandbox settings');
  if (sandbox.memoryMB !== undefined) {
    if (typeof sandbox.memoryMB !== 'number' || !Number.isSafeInteger(sandbox.memoryMB) || sandbox.memoryMB < 1024) {
      throw new Error('Sandbox memory must be a whole number of at least 1024 MB.');
    }
    profile.sandbox.memoryMB = sandbox.memoryMB;
  }
  for (const key of SANDBOX_BOOLEAN_KEYS) {
    if (sandbox[key] !== undefined) profile.sandbox[key] = boolean(sandbox[key], `Sandbox ${key}`);
  }
  if (profile.sandbox.networking === false) {
    throw new Error('This setup disables networking. Build My Sandbox needs internet access to download and provision tools. Enable networking in the configuration before importing it.');
  }

  if (source.features !== undefined) {
    const features = object(source.features, 'Features');
    knownKeys(features, FEATURE_KEYS, 'Features');
    for (const [key, value] of Object.entries(features)) profile.features![key] = boolean(value, `Feature ${key}`);
  }
  if (profile.features!.hostDownloadsWrite && !profile.features!.mapHostDownloads) {
    throw new Error('Allow writes to Downloads requires Map host Downloads to be enabled.');
  }

  if (!Array.isArray(source.apps) || !source.apps.every((id) => typeof id === 'string' && id.length > 0)) {
    throw new Error('Tools must be an array of non-empty app ids.');
  }
  const unknown: string[] = [];
  const dependencies: string[] = [];
  for (const id of new Set(source.apps as string[])) {
    const app = catalog.get(id);
    if (!app) unknown.push(id);
    else if (app.ui?.dependencyOnly) dependencies.push(id);
    else profile.apps.push(id);
  }
  if (profile.apps.length > MAX_SELECTED_TOOLS) throw new Error(`A setup can contain at most ${MAX_SELECTED_TOOLS} selected tools. Remove some tools before importing it.`);
  if (unknown.length) warnings.push(`${unknown.length} unknown tool(s) skipped: ${unknown.join(', ')}.`);
  if (dependencies.length) warnings.push(`${dependencies.length} dependency-only tool(s) removed from the selection; required dependencies are included automatically.`);

  if (source.mappedFolders !== undefined) {
    if (!Array.isArray(source.mappedFolders)) throw new Error('Mapped folders must be an array.');
    profile.mappedFolders = source.mappedFolders.map((value, index) => {
      const label = `Mapped folder ${index + 1}`;
      const folder = object(value, label);
      knownKeys(folder, ['hostFolder', 'sandboxFolder', 'readOnly'], label);
      return {
        hostFolder: absoluteWindowsPath(folder.hostFolder, `${label} host path`, true),
        ...(folder.sandboxFolder === undefined ? {} : { sandboxFolder: absoluteWindowsPath(folder.sandboxFolder, `${label} Sandbox path`) }),
        readOnly: boolean(folder.readOnly, `${label} read-only setting`),
      };
    });
  }
  return { profile, warnings };
}

/** Accept the canonical format, the former v1 export and old bundle profiles. */
export function parseConfiguration(input: unknown, catalog: ConfigurationCatalog): ImportedConfiguration {
  let value = input;
  if (typeof input === 'string') {
    if (new TextEncoder().encode(input).length > MAX_CONFIGURATION_BYTES) throw new Error('Configuration files must be smaller than 1 MB.');
    try { value = JSON.parse(input); }
    catch { throw new Error('That file is not valid JSON.'); }
  }
  const source = object(value, 'Configuration');
  if (source.version === CONFIGURATION_VERSION) {
    knownKeys(source, ['version', 'profile'], 'Configuration');
    return validateProfile(source.profile, catalog, false);
  }
  if (source.version === 1) {
    knownKeys(source, ['version', 'exportedAt', 'apps', 'sandbox'], 'Legacy configuration');
    return validateProfile({ apps: source.apps, sandbox: source.sandbox }, catalog, true);
  }
  if (source.version !== undefined) throw new Error('Unsupported configuration version.');
  return validateProfile(source, catalog, false);
}

export function configurationDocument(profile: SandboxProfile): SandboxConfiguration {
  return { version: CONFIGURATION_VERSION, profile: structuredClone(profile) };
}

/** Shared by the standalone Export button, bundle configuration and local save. */
export function serializeConfiguration(profile: SandboxProfile): string {
  return JSON.stringify(configurationDocument(profile), null, 2);
}
