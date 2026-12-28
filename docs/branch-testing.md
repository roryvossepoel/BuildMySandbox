# Testing Build My Sandbox

Use a fresh `.wsb` for each test. A previously downloaded file keeps the PowerShell script
that was embedded when it was built. Record the commit and the Windows build so results can
be reproduced.

## Choose a starting point

- **Testing a downloaded build?** Extract the `sandbox-manual-tests` artifact for the commit
  under test in [Validate](https://github.com/roryvossepoel/BuildMySandbox/actions/workflows/validate.yml).
  Skip to [Windows Sandbox checks](#windows-sandbox-checks).
- **Testing a code change?** Use Git, Node.js 22.12 or newer and npm. Clone the repository
  or use your existing checkout. Switch to the revision under test before installing dependencies.

```powershell
git clone https://github.com/roryvossepoel/BuildMySandbox.git
cd BuildMySandbox
npm ci
npm run dev -- --host 127.0.0.1
```

Open the local address printed by Vite. Leave the process running for the browser checks.
To generate the manual tests locally, run `npm run test:generate` in a second terminal
from the repository root. This recreates `validation-output/` and places the test files
in `validation-output/manual/`. Keep any results you want to retain outside that directory.

## Browser checks

### Save and restore

1. Start empty. Select Google Chrome, Visual Studio Code, CMTrace Open, PowerShell 7 and
   PsExec. Check that the builder includes WebView2 automatically.
2. Select **6 GB** of memory. Enable **Clipboard**, **Audio input**, **Map host Downloads**
   and **DNS recovery** for this browser test. Keep writes and the App Control fix off.
3. Choose **Export** and **Take the whole bundle**. Extract the ZIP and compare
   `configuration.json` with the exported JSON. The settings should match.
4. With browser storage available, reload. The builder should start empty with sharing and
   fixes off. Choose **Restore last setup** and verify all choices.
5. Reload and **Import** each JSON file separately. In the **WSB** preview, check for
   `6144` in `MemoryInMB`, the selected capabilities and a read-only mapping to
   `C:\Users\WDAGUtilityAccount\Downloads\Host Downloads`.
6. If available, try a legacy export or an older bundle profile. A malformed import should
   explain the error and leave the current setup intact.

### Layout, keyboard and links

1. Start empty. Search for `code`, add Visual Studio Code, change a setting and remove the app.
   The search should still contain `code`. Clear it and add a tool near the end of the
   Toy Box. Check that the list keeps its scroll position.
2. Open **Tool Details** with the keyboard. Tab and Shift+Tab should stay inside the dialog.
   Escape should return focus to the information button without moving the list.
3. Compare PowerShell 7, Google Chrome and Orca MSI Editor. Look for a pinned LTS release,
   automatic package selection and unverified release information respectively.
4. Check a narrow phone layout at 360 and 390 CSS pixels, a desktop and an ultrawide display.
   The information button should leave **InstalledPackagesView** readable. Check the
   Downloads path, FAQ and changelog for clipping or horizontal page scrolling.
5. Check that **Request a tool** targets the tool request form and **MIT licensed** opens
   the license file. No issue submission is needed.

## Windows Sandbox checks

Open each test in a fresh Windows Sandbox with internet access. Repeat on each available x64
and ARM64 host. A tool can use an emulated package, so record the actual architecture when
that matters. Check that the app opens and performs the test even if the Toolbox says **Ready**.

> [!IMPORTANT]
> Tests 01–08 enable clipboard sharing. Tests 03 and 04 also expose the host Downloads folder
> as read-only. Test 09 keeps both off. Review the matching JSON before opening a file and
> use a host account with suitable test data.

Each row has a standard `.wsb` and two optional variants, each with a matching `.json`.
Start with the standard file. Its optional fixes are off.

| Standard file | Expected result |
| --- | --- |
| `01-browsers.wsb` | Chrome and Firefox open normally and in private browsing mode. Check native Chrome package selection and first-run behavior. |
| `02-toolbox.wsb` | Visual Studio Code and CMTrace Open launch. WebView2 has no launch button. Start PowerShell 7 normally and with **PowerShell 7 as SYSTEM**. In the latter session, `whoami` should report SYSTEM. |
| `03-host-downloads-readonly.wsb` | 7-Zip opens. Read a harmless sample in `Downloads\Host Downloads`. A write to that sample should be refused. |
| `04-packaging-tools.wsb` | Seven tools and the Visual C++ x64 runtime become ready. See [Packaging tools](#packaging-tools). |
| `05-winget.wsb` | **Open CLI** shows the WinGet version. Verify a search from a fresh user shell. |
| `06-package-managers.wsb` | WinGet, Chocolatey, Scoop and UniGetUI are ready alongside WebView2 and the Visual C++ runtime. |
| `07-scoop.wsb` | Test Scoop independently of the other managers. Verify the default bucket and a package search. |
| `08-diagnostic-tools.wsb` | Seven tools and the shared Visual C++ runtime become ready. See [Diagnostic tools](#diagnostic-tools). |
| `09-winrust.wsb` | The x64 launcher passes its SHA-256 check. **Ready** means it is available. Setup starts only when **Open setup** is selected and requires administrator rights in the guest. |

Use `-dns-recovery.wsb` only for a guest that needs DNS recovery. This sets the guest DNS
server to `8.8.8.8` before the downloads. The `-dns-appcontrol.wsb` variant also disables
Smart App Control inside the guest. Use that variant only when both workarounds are needed.
For example, `01-browsers-dns-recovery.wsb` shows DNS recovery, Chrome and Firefox.
The combined variant adds the App Control step immediately after DNS recovery.

### Toolbox and WebView2

- Check the shortcut, taskbar, title bar and header icons. The Toolbox should show progress
  while background PowerShell windows stay hidden. Check elapsed time, download information,
  scrollbar clearance and scroll position during updates.
- An installation failure should leave other tools able to proceed. Save the error, resolve
  the cause and select **Retry** after the previous attempt stops. Check that a second
  simultaneous attempt cannot start.
- In test 02, verify that CMTrace Open renders a window. The installer checks the WebView2
  runtime files before and after a download and selects the native x64 or ARM64 standalone
  package when required. Retry uses the same checks.
- On launch, the Toolbox selects a complete runtime folder for the app and passes
  `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER` to that process only. See
  [WebView2 discovery in Windows Sandbox](https://github.com/MicrosoftEdge/WebView2Feedback/issues/5697)
  and [runtime distribution](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution).

### Packaging tools

| Tool | Check inside the guest |
| --- | --- |
| InstalledAppView | Inspect an AppX or MSIX manifest and compare with `Get-AppxPackage`. |
| InstalledPackagesView | Inspect the product and component information for an installed MSI. A fresh guest may have an empty inventory. |
| lessmsi | Inspect a trusted MSI, extract it to a guest folder and open the CLI help. |
| Dependencies | Check that the Visual C++ runtime has no launch button. Inspect a known x64 DLL with the GUI and CLI. Keep Windows protections in place if a warning appears. |
| WinMerge | Compare text files and folders. Check that the executable matches the guest architecture. |
| RegistryChangesView | Compare snapshots around a harmless change to a guest test value in HKCU. Keep the snapshots inside the guest. |
| HashMyFiles | Compare a sample file’s SHA-256 with `Get-FileHash`. |

### Package managers

Open the CLI for each selected tool. Check WinGet again in a new, ordinary user shell.
Review any source agreements before proceeding.

```powershell
winget --version
winget --info
winget source list
winget search --id 7zip.7zip --exact --source winget
```

For test 06, run `choco --version` and `choco source list`. Start UniGetUI after the managers
are ready, check that it detects them and inspect **Discover** and **Installed**.
For tests 06 and 07, run `scoop --version`, `scoop bucket list` and `scoop search 7zip`.
Record the exact error and installer log if any check fails. For an optional installation test,
use an approved package and review the prompts first.

See [WinGet in Windows Sandbox](https://learn.microsoft.com/en-us/windows/package-manager/winget/#install-winget-on-windows-sandbox),
[Chocolatey setup](https://docs.chocolatey.org/en-us/choco/setup/),
[community repository usage](https://docs.chocolatey.org/en-us/community-repository/community-packages-disclaimer/),
[the Scoop installer](https://github.com/ScoopInstaller/Install) and
[UniGetUI](https://github.com/Devolutions/UniGetUI).

### Diagnostic tools

| Tool | Check inside the guest |
| --- | --- |
| Detect It Easy | Inspect a known executable and confirm file type and signature information. |
| WinDirStat | Scan the guest system drive and inspect the treemap. |
| RegScanner | Search for a known registry value. On ARM64, check registry view coverage under emulation. |
| FullEventLogView | Filter local events and export a small sample. |
| TaskSchedulerView | Inspect scheduled tasks without changing their state. |
| Autoruns | Review the license if prompted and inspect startup entries without editing them. |
| Everything | Search for a known file and record any indexing permission prompt. |

On ARM64, check for native versions of Detect It Easy, WinDirStat, Autoruns and Everything.
The three NirSoft utilities in this test use x64 packages.

## Report results

Record the commit, Windows build, host architecture, test filename, result and exact error.
For a failure, save a screenshot and the relevant logs **before closing Windows Sandbox**.

- `C:\SandboxToolbox\Logs\BuildMySandbox.log`
- `C:\SandboxToolbox\Logs\ProvisioningState.log`

For WebView2 failures, including `0x80040902`, also look for
`C:\Windows\Temp\msedge_installer.log` and
`C:\ProgramData\Microsoft\EdgeUpdate\Log\MicrosoftEdgeUpdate.log`. Check
`%LOCALAPPDATA%\Temp` if needed. See [Microsoft’s installer log guidance](https://learn.microsoft.com/en-us/troubleshoot/microsoft-edge/manageability/update-install-rollback-failures).

Remove secrets, identifying paths and unrelated data before sharing evidence in a
[bug report](https://github.com/roryvossepoel/BuildMySandbox/issues/new?template=bug-report.yml).
For a security issue, follow the [security policy](https://github.com/roryvossepoel/BuildMySandbox/blob/main/SECURITY.md).
