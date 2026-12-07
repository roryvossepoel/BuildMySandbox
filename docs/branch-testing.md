# Reliability branch: practical test guide

This checklist is for `improvements/sandbox-reliability`. The public website continues to use `main` until the branch is reviewed and merged. Test a freshly generated Sandbox; previously downloaded `.wsb` files keep their embedded runner.

## Open the branch version of the builder

With Git and Node.js 22.12 or newer installed, use a separate checkout:

```powershell
git clone --branch improvements/sandbox-reliability https://github.com/roryvossepoel/BuildMySandbox.git BuildMySandbox-test
cd BuildMySandbox-test
npm ci
npm run dev -- --host 127.0.0.1
```

Open the local address printed by Vite. Keep that terminal open while testing. The local builder generates self-contained `.wsb` files, including the Chrome installation script used by this branch.

## 1. Configuration round trip

Do this once in a desktop browser; it does not require a running Sandbox.

1. Start empty and add **Google Chrome, Visual Studio Code, CMTrace Open, PowerShell 7 and PsTools**. WebView2 should appear as an automatic dependency.
2. Change memory to **6 GB**. Enable **Clipboard**, **Audio input**, **Host Downloads (read-only)** and **DNS recovery**. Leave write access and the App Control workaround disabled.
3. Export the configuration and download the full bundle.
4. Reload the builder. It should start empty with optional sharing and fixes disabled. Choose **Restore last setup** explicitly, and check that your setup returns.
5. Reload again, import the exported configuration and compare all settings. Repeat with `configuration.json` extracted from the bundle. Both imports should produce the same setup.
6. Inspect the WSB preview. It should contain `MemoryInMB` of `6144`, explicit `Enable`/`Disable` values for the capability toggles, and a read-only mapping to `C:\Users\WDAGUtilityAccount\Downloads\Host Downloads`.
7. If you have an older exported configuration or a bundle containing a raw profile, import that too. Unsupported or malformed content should explain the problem and preserve your current setup.

## 2. Search, scrolling and keyboard navigation

1. Search for `code`, add VS Code, change a setting and remove it again. The search text should remain `code`.
2. Clear the search and scroll down the Toy Box. Add or remove a lower tool. The list should keep its position without flashing to the top.
3. Open a tool's information dialog using the keyboard. Tab and Shift+Tab should stay inside it. Escape should close it and return focus to the information button without moving the list.
4. Compare PowerShell 7, Chrome and Orca details. The pinned LTS version, installer-selected architecture and unverified release information should be clearly distinguishable.
5. Check the layout at your normal desktop width and on an ultrawide display. Controls and dialogs should stay usable without horizontal page scrolling.

## 3. Fresh Sandbox tests on ARM64 and x64

Repeat the following on each available architecture. Close Windows Sandbox completely between files.

You can generate your own files from the local builder, or run `npm run test:generate` and use the `.wsb` files in `validation-output/manual`. The same files are attached as the **sandbox-manual-tests** artifact of a successful GitHub **Validate** workflow run. Each of the three tests has a standard version, a DNS-recovery version and a version with both DNS recovery and the App Control performance fix.

**If your device needs the DNS workaround, use the files ending in `-dns-recovery.wsb`.** Start with `01-browsers-dns-recovery.wsb`, then use `02-toolbox-dns-recovery.wsb` and `03-host-downloads-readonly-dns-recovery.wsb`. These files apply the existing `8.8.8.8` DNS workaround inside the Sandbox before downloading apps. The Toolbox should first show **DNS recovery**, then the selected tools. The browser test has three steps in total: DNS recovery, Chrome and Firefox.

**If your device also needs the App Control performance fix, use `01-browsers-dns-appcontrol.wsb` first.** This enables both workarounds before app installation: DNS recovery, then the existing fix that disables Smart App Control inside the Sandbox. Expect **four steps**: DNS recovery, App Control performance fix, Chrome and Firefox. Continue with `02-toolbox-dns-appcontrol.wsb` and `03-host-downloads-readonly-dns-appcontrol.wsb` for the other tests.

These fixes affect only the Sandbox guest. Choose them based on your device's needs; both variants work on ARM64 and x64, and ARM64 alone does not enable either fix automatically. Standard test files keep both fixes disabled. A failed download reporting that a remote name could not be resolved is a DNS failure before installation starts.

| File | What to check |
| --- | --- |
| `01-browsers.wsb` | Chrome and Firefox download and install; both launch from the Toolbox with their expected actions. Chrome uses the host's native package. First-run onboarding remains suppressed. |
| `02-toolbox.wsb` | VS Code opens; CMTrace Open starts with WebView2 detected; WebView2 has no launch button; PowerShell 7 opens normally and **as SYSTEM**. In the latter, `whoami` should report the SYSTEM account. |
| `03-host-downloads-readonly.wsb` | The guest's `Downloads\Host Downloads` folder exposes the host Downloads folder as read-only. Opening a harmless test file works; modifying it in the guest is refused. |

The matching `-dns-recovery.wsb` and `-dns-appcontrol.wsb` files perform the same checks with the selected fixes enabled. All nine manual test files enable clipboard sharing for copying commands and logs between the host and Sandbox. All variants include a matching configuration JSON for inspecting or importing their settings.

### WebView2 in test 02

WebView2 checks the actual Evergreen Runtime files before downloading; a registered version alone is not enough. When installation is needed, it uses Microsoft's full native ARM64 or x64 Evergreen Standalone Installer through the Toolbox's download and installer monitoring. The runtime files are checked again before the step becomes Ready. The first attempt and Retry follow the same path.

Windows Sandbox can contain WebView2 files that apps fail to discover automatically, as reported in [Microsoft's WebView2 issue 5697](https://github.com/MicrosoftEdge/WebView2Feedback/issues/5697). The Toolbox selects a complete runtime folder again whenever **Start** launches CMTrace Open, then passes that folder only to the new app process through `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER`. This does not change the machine, user or Toolbox environment. A successful test requires the CMTrace Open window to render; a Ready label alone is not an end-to-end launch test.

On ARM64, the downloaded package is `MicrosoftEdgeWebView2RuntimeInstallerARM64.exe`; on x64 it is `MicrosoftEdgeWebView2RuntimeInstallerX64.exe`. The complete installer is substantially larger than the earlier bootstrapper, so expect a visible package download. WebView2 remains a dependency without a launch button. After it becomes Ready, start **CMTrace Open** and confirm that its window renders.

The earlier `-2147219198` (`0x80040902`) installer failure is not treated as success. The standalone route avoids the bootstrapper's secondary download, but its effect on that specific failure still needs an actual Sandbox test. If WebView2 fails again, save the Toolbox log and Microsoft's installer logs before closing the Sandbox:

- `C:\Windows\Temp\msedge_installer.log`
- `C:\ProgramData\Microsoft\EdgeUpdate\Log\MicrosoftEdgeUpdate.log`
- If those are absent, look for the same filenames under `%LOCALAPPDATA%\Temp`.

These are Microsoft's documented [installation and update log locations](https://learn.microsoft.com/en-us/troubleshoot/microsoft-edge/manageability/update-install-rollback-failures). The [WebView2 distribution guide](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution) describes runtime detection and silent standalone installation.

### Toolbox checks

During provisioning, check that the Toolbox opens promptly, shows the actual current phase and useful elapsed/download information, and ends in either Ready or a visible error. A failed tool must not silently prevent unrelated tools from being attempted.

Check the Build My Sandbox logo on the desktop shortcut, in the Toolbox title bar and header, and on the taskbar. Installation PowerShell windows should stay hidden; progress remains in the Toolbox.

When the app list needs a vertical scrollbar, check that a small gap separates the cards' right edge from the scrollbar. Without a scrollbar, the cards should keep their full available width. Resizing or updating a row should preserve the list's scroll position.

If an app fails naturally, save the error first. After correcting the cause, use **Retry** and check that it returns to Ready without a second concurrent attempt. You do not need to deliberately break your host's networking to test this branch.

## What to send back

For each architecture, a short result is enough:

```text
Branch/commit:
Windows version/build:
Host: ARM64 / x64
Configuration export/import/restore: pass / fail
Search/scroll/keyboard: pass / fail
Browsers: pass / fail
Toolbox + SYSTEM: pass / fail
Read-only Host Downloads: pass / fail
Failed tool and exact message, if any:
```

For a failure, attach a screenshot and these files **before closing the Sandbox**:

The supplied test files have clipboard sharing enabled, so the log files can be copied back to the host before closing the Sandbox. A screenshot of the error is also useful on its own.

- `C:\SandboxToolbox\Logs\BuildMySandbox.log`
- `C:\SandboxToolbox\Logs\ProvisioningState.log`
- The configuration JSON or `.wsb` used for that test.

The automated checks validate the site, configuration data, generated PowerShell syntax and selected regressions. They do not replace real installation and launch tests in Windows Sandbox on ARM64 and x64.

## Additional packaging-tool trial (dev/packaging-tools)

Use `04-packaging-tools.wsb` on x64 and ARM64, or the DNS-only / combined variants only if the corresponding workaround is necessary on your guest. Host Downloads is read-only and clipboard is enabled for this manual fixture. Expect 8 tool steps (7 selected tools and the automatically added Visual C++ x64 runtime), plus any selected fixes.

| Tool | Manual pass criteria |
| --- | --- |
| InstalledAppView | Opens and displays installed AppX/MSIX apps; view a manifest. Compare results with Get-AppxPackage; a clean Sandbox may have only a small catalog. |
| InstalledPackagesView | Opens; use a known MSI-installed application to check the product/component information. An empty inventory on a clean Sandbox is not an installation failure. |
| lessmsi | Open a trusted test MSI, view properties/tables and extract its files into a guest-local folder. Open CLI and run lessmsi.exe with help. |
| Dependencies | Runtime shows Ready, no Start button. Launch GUI and inspect a known x64 DLL; exercise the CLI. On ARM64 do not claim native ARM64 DLL analysis until verified. The older unsigned program can be subject to Windows warnings; do not bypass protections merely to make a test pass. |
| WinMerge | Compare two small text files and two folders. Verify the PE architecture of WinMergeU.exe matches the guest (x64/ARM64). |
| RegistryChangesView | Create a guest-local snapshot, change a harmless HKCU test value, then compare and identify the change. Do not copy entire registry snapshots to shared storage. |
| HashMyFiles | Hash a test file and compare SHA-256 with Get-FileHash. |

Close the Sandbox between architecture tests. Save the normal provisioning logs when reporting a failure, not the contents of analyzed files or registry snapshots. Confirm the real app functionality rather than relying on Ready alone.

## WinGet trial (dev/winget)

Select **WinGet** in the Toy Box or open the generated `05-winget.wsb`. Run on x64 and ARM64. The DNS workaround variants are available only for guests that actually need them; the standard test does not alter DNS or App Control. Clipboard is enabled in the manual fixture.

WinGet and Microsoft Store are not included in a clean Windows Sandbox. This opt-in uses Microsoft's documented Windows PowerShell 5.1 bootstrap: NuGet, the stable Microsoft.WinGet.Client module from PSGallery, and Repair-WinGetPackageManager -AllUsers. If needed, register App Installer for the Sandbox account. The same bounded worker is used for the initial attempt and Retry. Ready requires the actual CLI to return a version, not just an AppX registration.

After Ready, click **Open CLI** in the Toolbox and run:

```powershell
winget --version
winget --info
winget source list
winget search --id 7zip.7zip --exact --source winget
```

If a source agreement is displayed, review it and decide whether to accept. To test installation, optionally install 7-Zip in this disposable guest after reviewing the package and any prompts:

```powershell
winget install --id 7zip.7zip --exact --source winget
winget list --id 7zip.7zip --exact
```

Also verify the command in a newly opened, normal PowerShell or Command Prompt (not SYSTEM). Record the WinGet version and whether install/search worked on each architecture. If provisioning fails, record the Toolbox error and `C:\SandboxToolbox\Logs\BuildMySandbox.log`. No source agreements are accepted by the bootstrap, no package installs are triggered automatically, and the existing app provisioning is not switched to WinGet. The project embeds only bootstrap source code; Microsoft binaries are downloaded in the guest.

Official guidance: https://learn.microsoft.com/en-us/windows/package-manager/winget/#install-winget-on-windows-sandbox

## Package manager trial (dev/package-managers)

Use `06-package-managers.wsb` on x64 and ARM64, or the `-dns-appcontrol` variant if both existing guest-only fixes are necessary. Selectable tools: WinGet, Chocolatey, Scoop and UniGetUI. UniGetUI includes two automatic runtime dependencies (Visual C++ and WebView2). The Toolbox should show six tools (plus any selected fixes). No unrelated apps are installed automatically.

- Chocolatey: Open CLI, run `choco --version` and `choco source list`. It uses the official 2.7.5 MSI, not the community feed for the CLI bootstrap. For an individual manual test, review `choco search 7zip --exact` and optionally install an approved package. The public feed is not intended for organizational mass deployment. Use an internal feed for such deployments.
- Scoop: Open CLI, run `scoop --version`, `scoop bucket list` and `scoop search 7zip`. The official installer supports a Sandbox account and can download ZIPs without Git. Build My Sandbox loads the installer functions and uses its existing .NET ZIP extractor for the temporary extraction directories, avoiding Microsoft.PowerShell.Archive autoload failures observed on ARM64. Installer output and exceptions are logged. If a previous attempt left a partial Scoop directory, retain it under a backup name before retrying; the bootstrap does not erase existing Scoop installations. No additional buckets, Git, or persistent execution-policy changes are requested by this project.
- UniGetUI: after all selected tools are Ready, click Start. Verify that the GUI opens and recognizes the selected package managers. Inspect Discover and Installed. Confirm the native executable architecture; no package installation or automated updates should be initiated as part of this test.
- WinGet: Open CLI, run `winget --version`. Existing bootstrap remains unchanged.

Install only packages you have reviewed and are permitted to use. The managers' open-source licenses do not grant rights to the software they download. Confirm x64/ARM64 behavior and report failed tool messages and provisioning logs. Keep the existing security defaults; optional workarounds are not automatic.

Sources: [Chocolatey setup](https://docs.chocolatey.org/en-us/choco/setup/), [community repository usage](https://docs.chocolatey.org/en-us/community-repository/community-packages-disclaimer/), [Scoop installer](https://github.com/ScoopInstaller/Install), [UniGetUI portable mode](https://github.com/Devolutions/UniGetUI/blob/v2026.3.6/docs/PORTABLE.md).

## Diagnostic tools trial (dev/diagnostic-tools)

Use `08-diagnostic-tools.wsb` on x64 and ARM64, or the `-dns-appcontrol` variant if both optional fixes are required inside the guest. The seven tools and the shared Visual C++ runtime should finish Ready. Close and recreate the disposable guest between architecture tests.

- Detect It Easy: open a known EXE (e.g. notepad.exe) for static inspection; verify signature database and file-type display.
- WinDirStat: scan C: and verify the treemap.
- RegScanner: search a known key/value. On ARM64 validate native registry-view coverage under emulation.
- FullEventLogView: display local Windows event logs and export a small filtered result.
- TaskSchedulerView: display local scheduled tasks without changing their state.
- Autoruns: start the native build and review the Sysinternals EULA if prompted; inspect autostarts without modifying them.
- Everything: launch the native stable portable version and search for a known file. If prompted about NTFS indexing permissions, choose how to proceed in the guest; the bootstrap does not install a service or enable shell integration.

For ARM64 confirm native executable architecture for Everything, WinDirStat, Detect It Easy and Autoruns. The three NirSoft utilities use x64 emulation. Report any missing modules or failed actions. These are source-reviewed configurations, not completed Windows tests.

The selectable limit remains 20. The full catalog is still generated for PowerShell syntax validation; WSB budget regression now checks costly legal selections, sorted windows and deterministic randomized combinations (not exhaustive). The generator still rejects every actual command at or above 31,000 characters, and the UI disables invalid exports until the setup is reduced.
