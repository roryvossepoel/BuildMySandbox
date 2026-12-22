import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import type { AppManifest } from '../src/types.js';

const appsDirectory = join(process.cwd(), 'apps');
const manifests = readdirSync(appsDirectory)
  .filter((name) => name.endsWith('.json'))
  .map((name) => JSON.parse(readFileSync(join(appsDirectory, name), 'utf8')) as AppManifest);

test('every catalog download has explicit version and package-architecture information', () => {
  assert.ok(manifests.length > 0);
  for (const app of manifests) {
    const metadata = app.packageMetadata;
    assert.ok(metadata, `${app.id}: missing package metadata`);
    assert.ok(['pinned', 'evergreen', 'unverified'].includes(metadata.versionPolicy), app.id);
    assert.ok(['x64', 'arm64', 'x86', 'auto', 'mixed', 'unknown'].includes(metadata.packageArchitecture), app.id);
    if (metadata.versionPolicy === 'pinned') {
      assert.ok(metadata.version?.trim(), `${app.id}: missing pinned version`);
      assert.ok(metadata.channel === 'stable' || metadata.channel === 'lts', app.id);
    }
    if (metadata.packageArchitecture === 'auto' || metadata.packageArchitecture === 'mixed') {
      assert.ok(metadata.architectureNote?.trim(), `${app.id}: explain installer or launcher selection`);
    }
    if (metadata.lastVerifiedDate) {
      const parsed = new Date(metadata.lastVerifiedDate);
      assert.equal(parsed.toISOString().slice(0, 10), metadata.lastVerifiedDate, `${app.id}: invalid review date`);
    }
  }
});

test('floating downloads never advertise a fixed installed or release version', () => {
  for (const app of manifests) {
    const metadata = app.packageMetadata!;
    if (metadata.versionPolicy === 'pinned') continue;
    assert.equal(metadata.version, undefined, `${app.id}: floating URL must not carry a pinned version`);
    if (metadata.versionPolicy === 'unverified') {
      assert.equal(metadata.channel, undefined, `${app.id}: unverified sources must not claim a release channel`);
      assert.ok(metadata.sourceNote?.trim(), `${app.id}: explain the unverified source`);
    }
  }
});

test('pinned GitHub versions match both the release tag and the installer asset', () => {
  for (const app of manifests) {
    const metadata = app.packageMetadata!;
    if (metadata.versionPolicy !== 'pinned') continue;
    const url = new URL(app.install.url);
    if (url.hostname !== 'github.com') continue;
    assert.ok(metadata.version, `${app.id}: missing pinned version`);
    const path = url.pathname;
    const release = path.match(/\/releases\/download\/([^/]+)\/([^/]+)$/);
    assert.ok(release, `${app.id}: pinned GitHub release asset expected`);
    const tag = decodeURIComponent(release[1]);
    assert.equal(tag.replace(/^(release\/)?v/, ''), metadata.version, `${app.id}: release tag disagrees with metadata`);
    const assetName = decodeURIComponent(release[2]);
    // CMTrace Open deliberately renames its versioned portable binary to keep
    // the existing detection and Toolbox launch paths stable across upgrades.
    if (app.id === 'cmtrace-open') {
      assert.equal(app.install.type, 'portable');
      assert.equal(assetName, `CMTrace-Open_${metadata.version}_x64.exe`);
      assert.equal(app.install.fileName, 'CMTraceOpen.exe');
      assert.equal(app.detection.type, 'file');
      const target = app.install.extractTo + '\\' + app.install.fileName;
      assert.equal(app.detection.value, target);
      assert.ok(app.actions?.some(action => action.type === 'app' && action.path === target));
    } else {
      assert.equal(assetName, app.install.fileName, `${app.id}: downloaded filename mismatch`);
    }
    const assetVersion = app.id === '7zip' ? metadata.version.replaceAll('.', '') : metadata.version;
    if (app.id === 'dependencies') {
      // Upstream puts the version in the release tag, not in this asset name.
      assert.equal(app.install.fileName, 'Dependencies_x64_Release_.without.peview.exe.zip');
    } else if (app.id === 'windirstat') {
      assert.equal(tag, 'release/v' + metadata.version);
      assert.equal(app.install.fileName, 'WinDirStat.zip');
    } else if (app.id === 'unigetui') {
      // Upstream uses fixed architecture-specific archive names; the tag pins the version.
      assert.equal(app.install.fileName, 'UniGetUI.x64.zip');
    } else if (app.id === 'winrust') {
      assert.equal(tag, 'v' + metadata.version);
      assert.equal(assetName, 'WinRust.exe');
      assert.equal(url.origin + path, 'https://github.com/HuhDept/WinRust/releases/download/' + tag + '/WinRust.exe');
    } else {
      assert.ok(assetName.includes(assetVersion), `${app.id}: installer name disagrees with metadata`);
    }
    if (app.install.arm64Url) {
      const arm = new URL(app.install.arm64Url);
      assert.equal(arm.origin, url.origin);
      assert.equal(arm.pathname.split('/').slice(0,-1).join('/'), path.split('/').slice(0,-1).join('/'));
      assert.equal(arm.pathname.split('/').at(-1), app.install.arm64FileName);
      if (app.id === 'unigetui') assert.equal(app.install.arm64FileName, 'UniGetUI.arm64.zip');
      else assert.ok(app.install.arm64FileName?.includes(assetVersion));
    }
  }
});

test('multi-architecture archives name the executable offered by the Toolbox', () => {
  for (const app of manifests.filter((item) => item.packageMetadata?.packageArchitecture === 'mixed')) {
    const actions = (app.actions ?? []).map((action) => [action.path, action.command, action.arguments].filter(Boolean).join(' ')).join(' ');
    const note = app.packageMetadata!.architectureNote!;
    const executables = (actions.match(/[a-z0-9_.-]+\.exe/gi) ?? [])
      .filter((name) => !['cmd.exe', 'powershell.exe'].includes(name.toLowerCase()));
    assert.ok(executables.length > 0, `${app.id}: identify the Toolbox executable`);
    for (const executable of executables) {
      assert.ok(note.toLowerCase().includes(executable.toLowerCase()), `${app.id}: description hides the configured ${executable} action`);
    }
  }
});
