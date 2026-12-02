export type Architecture = 'x64' | 'arm64' | 'x86';
export type InstallType = 'exe' | 'msi' | 'zip' | 'portable' | 'script';
export type AppActionType = 'app' | 'command' | 'folder';

export interface AppAction {
  name: string;
  type: AppActionType;
  path?: string;
  command?: string;
  arguments?: string;
  elevated?: boolean;
  startMenu?: boolean;
  ui?: boolean;
  uiLabel?: string;
}

export interface AppManifest {
  id: string;
  name: string;
  description?: string;
  publisher?: string;
  homepage?: string;
  category: string;
  architectures?: Architecture[];
  packageMetadata?: {
    versionPolicy: 'pinned' | 'evergreen' | 'unverified';
    version?: string;
    channel?: 'stable' | 'lts';
    packageArchitecture: Architecture | 'auto' | 'mixed' | 'unknown';
    architectureNote?: string;
    sourceNote?: string;
    lastVerifiedDate?: string;
  };
  dependencies?: string[];
  install: {
    type: InstallType;
    url: string;
    fileName?: string;
    arm64Url?: string;
    arm64FileName?: string;
    silentArgs?: string;
    extractTo?: string;
    postInstall?: string[];
  };
  detection: {
    type: 'file' | 'registry' | 'command';
    value: string;
  };
  actions?: AppAction[];
  ui?: {
    icon?: string;
    badge?: string;
    recommended?: boolean;
    dependencyOnly?: boolean;
  };
}

export interface SandboxProfile {
  id: string;
  name: string;
  description?: string;
  sandbox: {
    memoryMB?: number;
    networking?: boolean;
    clipboard?: boolean;
    vGpu?: boolean;
    audioInput?: boolean;
    videoInput?: boolean;
    printerRedirection?: boolean;
    protectedClient?: boolean;
  };
  features?: Record<string, boolean>;
  apps: string[];
  mappedFolders?: Array<{
    hostFolder: string;
    sandboxFolder?: string;
    readOnly: boolean;
  }>;
}
