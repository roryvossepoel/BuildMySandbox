# Diagnostic tools trial

Reviewed 2026-12-07. Direct downloads only; no binaries are embedded, hosted or redistributed. All ZIP contents remain available. Native-file aliases are copies of original bytes for a stable Toolbox launch path. License review is not legal advice.

| Tool | Source and license | Architecture / runtime |
| --- | --- | --- |
| Detect It Easy | [Upstream 4.0.0 release](https://github.com/horsicq/DIE-engine/releases/tag/4.0.0), MIT project with bundled component notices | Native x64 and ARM64 Qt 6 archives; use existing shared Visual C++ runtime |
| WinDirStat | [Upstream 2.9.3 release](https://github.com/windirstat/windirstat/releases/tag/release%2Fv2.9.3), GPL | Multi-architecture ZIP, select native directory |
| RegScanner | [NirSoft](https://www.nirsoft.net/utils/regscanner.html), restricted freeware redistribution | x64, emulation on ARM64 |
| FullEventLogView | [NirSoft](https://www.nirsoft.net/utils/full_event_log_view.html), restricted freeware redistribution | x64, emulation on ARM64 |
| TaskSchedulerView | [NirSoft](https://www.nirsoft.net/utils/task_scheduler_view.html), restricted freeware redistribution | x64, emulation on ARM64 |
| Autoruns | [Microsoft download](https://learn.microsoft.com/en-us/sysinternals/downloads/autoruns) and [license](https://learn.microsoft.com/en-us/sysinternals/license-terms) | Native x64 / ARM64, user reviews EULA |
| Everything | [voidtools downloads](https://www.voidtools.com/downloads/), [license](https://www.voidtools.com/License.txt) | Stable 1.4.1.1032, native x64 / ARM64 |

NirSoft's terms forbid sale or distribution as part of a commercial product. Microsoft restricts publishing Sysinternals software for others to copy. The free MIT-licensed builder links to official sources and downloads inside the user's guest. If the project distribution or commercial terms change, review again. Everything uses the stable portable archive and does not automatically add a service or context-menu handler. No additional runtime types have been introduced.

Upstream release pages and package layout metadata have been reviewed. On 2026-12-07 the maintainer confirmed that all seven tools work in Windows Sandbox on both x64 and ARM64 after publication. This records the reported overall practical result; separate per-feature logs were not supplied. See the [branch testing guide](branch-testing.md).
