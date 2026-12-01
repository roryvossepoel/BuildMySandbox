# Packaging tools trial

Scope: dev branch only; no publication of packages, releases, or binaries. This is a technical and licensing review, not a legal opinion.

All applications are downloaded directly by the user's Sandbox from the original publisher. Complete ZIP contents and license notices are preserved; no vendor binary is modified, embedded, mirrored or sold. Build My Sandbox is a free MIT-licensed project. If its distribution or commercial terms change, review these tools again.

| Tool | License/source | Decision |
| --- | --- | --- |
| InstalledAppView | [Publisher](https://www.nirsoft.net/utils/installed_app_view.html): freeware, free unmodified distribution outside a commercial product | Direct download only |
| InstalledPackagesView | [Publisher](https://www.nirsoft.net/utils/installed_packages_view.html): same restriction | Direct download only |
| RegistryChangesView | [Publisher](https://www.nirsoft.net/utils/registry_changes_view.html): same restriction | Direct download only |
| HashMyFiles | [Publisher](https://www.nirsoft.net/utils/hash_my_files.html): free unmodified distribution without charge | Direct download only |
| lessmsi | [MIT license](https://github.com/activescott/lessmsi/blob/master/LICENSE); [release](https://github.com/activescott/lessmsi/releases/tag/v2.12.9) | Portable x86; .NET Framework 4.8 |
| Dependencies | [MIT project](https://github.com/lucasg/Dependencies); [release](https://github.com/lucasg/Dependencies/releases/tag/v1.11.1) | Official x64 archive without PEView; older unsigned binary; test, do not bypass warnings |
| WinMerge | [GPL](https://manual.winmerge.org/en/Introduction.html); [downloads](https://winmerge.org/downloads/) | Portable native x64/ARM64 |
| Visual C++ Runtime | [Microsoft download/terms](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist/) | Direct official download, no redistribution; dependency only |

Excluded: Master Packager Community and Universal Extractor 2 because the integration or bundled-component licensing is not sufficiently clear for the project.

Reviewed 2026-12-02. Architecture metadata describes the selected package, not a completed functional Sandbox test. ARM64 emulation still requires manual validation, especially registry view coverage and static dependency resolution. No installation/launch in an actual Windows Sandbox has yet been confirmed.
