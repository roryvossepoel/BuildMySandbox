# Build My Sandbox

![Build My Sandbox — Build your perfect Windows Sandbox. Pick tools, tweak settings and export your Sandbox.](docs/assets/build-my-sandbox-header.svg)

[![Validation](https://github.com/roryvossepoel/BuildMySandbox/actions/workflows/validate.yml/badge.svg?branch=main)](https://github.com/roryvossepoel/BuildMySandbox/actions/workflows/validate.yml)
[![Website](https://img.shields.io/badge/Open%20the%20builder-buildmysandbox.com-8b7cf6)](https://buildmysandbox.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-e6b84d)](LICENSE)

Build My Sandbox is an open-source builder for **Windows Sandbox**. Choose your tools, adjust the Sandbox settings and download a configuration that sets up your workspace when it starts. Follow installation progress and launch your tools from the included Toolbox.

**[Open the builder →](https://buildmysandbox.com/)** · [FAQ](https://buildmysandbox.com/faq.html) · [Changelog](https://buildmysandbox.com/changelog.html) · [Contributing](CONTRIBUTING.md)

The builder runs in your browser. No account or local installation of Build My Sandbox is required.

## From an empty Sandbox to your own toolbox

1. **Pick your tools.** Add the apps you need from the alphabetically sorted Toy Box. Required dependencies are included automatically.
2. **Make it yours.** Set memory, clipboard, vGPU and mapped folders. Enable optional fixes only when your Windows host needs them.
3. **Review and export.** Inspect the generated `.wsb` and PowerShell, then download the configuration or the complete bundle.
4. **Open your `.wsb`.** Windows Sandbox starts, the selected tools are provisioned and the Toolbox shows their progress.

To run the generated configuration, Windows Sandbox must be available and enabled on your Windows host. Provisioning needs internet access to download the selected tools. The [FAQ](https://buildmysandbox.com/faq.html) covers requirements, supported settings and troubleshooting, with links to Microsoft documentation.

### What you download

| Export | Contents | Use it for |
| --- | --- | --- |
| **`.wsb` file** | Windows Sandbox settings with the PowerShell bootstrap embedded | Starting your configured Sandbox directly |
| **Complete bundle** | The same `.wsb`, plus `runner.ps1`, `configuration.json` and `README.txt` | Reviewing, keeping or customizing the generated files |
| **Configuration export** | A versioned JSON document with tools, Sandbox settings, shared folders and optional fixes | Importing the same setup later or sharing it with someone else |

The `.wsb` is self-contained as a configuration; application installers are downloaded when provisioning runs. The separate `runner.ps1` in the bundle is a readable copy for inspection and customization.

The Export button and the bundle use the same configuration format. Older configuration exports and bundle profiles remain importable. Changes are also saved in the current browser when storage is available; every new visit starts empty, and **Restore last setup** reapplies the saved setup only when you choose it.

## A Toolbox that stays useful

The **Build My Sandbox Toolbox** opens while provisioning runs and shows each tool or fix as **Pending**, **Working**, **Ready** or **Failed**. Active tools show their current phase, elapsed time and downloaded bytes; a percentage appears only when the server supplies a file size.

| Action | Available when |
| --- | --- |
| **Start an app** | Its installation is ready and a launch action is defined |
| **Open setup** | WinRust has downloaded and passed its SHA-256 check. Choose which desktop components to install inside the Sandbox. |
| **Open a private browser window** | Chrome or Firefox is installed |
| **PowerShell 7 as SYSTEM** | Both PowerShell 7 and PsExec are included in the build |
| **Command Prompt or Windows PowerShell 5 as SYSTEM** | PsExec is included in the build |
| **Retry** | An app installation failed and its previous attempt has finished |

Dependencies remain visible, too. For example, CMTrace Open brings in **Microsoft Edge WebView2 Runtime**. The runtime shows its installation status without an unnecessary launch button.

## Pick the tools you need

| Area | Tools |
| --- | --- |
| Browsers | Google Chrome, Mozilla Firefox |
| Editors and shells | Notepad++, PowerShell 7, Visual Studio Code, WinRust (x64) |
| Logs and diagnostics | Autoruns, CMTrace Classic, CMTrace Open, Dependencies, FullEventLogView, Process Explorer, Process Monitor, RegistryChangesView, Sigcheck, TaskSchedulerView |
| Packaging and utilities | 7-Zip, Detect It Easy, Everything, HashMyFiles, IconsExtract, InstalledAppView, InstalledPackagesView, lessmsi, Orca MSI Editor, PsExec, RegScanner, Regshot, UninstallView, WinDirStat, WinMerge |
| Package managers | WinGet, Chocolatey, Scoop, UniGetUI |
| Dependencies | Microsoft Edge WebView2 Runtime, Microsoft Visual C++ Runtime (x64) |

The [application manifests](apps/) define downloads, detection, dependencies and launch actions. Tool Details explains whether a download pins a release, follows the vendor's current release or has an unverified version. Package architecture is listed separately from host compatibility.

**Architecture support is per app.** Where separate installers are needed, the installation logic can select the appropriate package for x64 or ARM64. This does not mean every catalog app has a native ARM64 build; check the relevant manifest and vendor support for your device.

Missing something? [Request a tool](https://github.com/roryvossepoel/BuildMySandbox/issues/new?template=tool-request.yml) or contribute a manifest.

## Built to inspect and adapt

- **Generate locally.** The browser creates the configuration and scripts without an application backend or database.
- **Keep the output readable.** Generated `.wsb` and PowerShell files can be reviewed and edited.
- **Describe apps as data.** Manifests keep package details and launch actions separate from the website UI.
- **Declare dependencies.** Required runtimes and tools are resolved before provisioning.
- **Choose host integration explicitly.** Clipboard, mapped folders and other Sandbox settings are visible in the builder.

## Run the builder locally

Use the [website](https://buildmysandbox.com/) to build a Sandbox, or fork this repository to change the builder itself. You can also [download the source ZIP](https://github.com/roryvossepoel/BuildMySandbox/archive/refs/heads/main.zip).

For development, use **Node.js 22.12 or newer** and npm; CI uses Node.js 22:

```bash
git clone https://github.com/roryvossepoel/BuildMySandbox.git
cd BuildMySandbox
npm ci
npm run dev
```

Open the local URL printed by Vite. Before submitting a change, check TypeScript, run the schema and generator tests, and build the production site:

```bash
npm run check
npm test
npm run build
```

`npm run preview` serves the production build locally. For browser regression tests, run `npx playwright install chromium` once, followed by `npm run test:browser`. CI also checks catalog consistency, internal links and generated scripts with **Windows PowerShell 5.1**.

The [reliability branch test guide](docs/branch-testing.md) covers practical ARM64/x64 validation. `npm run test:generate` creates self-contained Sandbox test files in `validation-output/manual`.

### Repository map

| Location | Purpose |
| --- | --- |
| [`apps/`](apps/) | Application manifests, dependencies and launch actions |
| [`src/`](src/) | Website, configuration generator and Toolbox UI |
| [`public/`](public/) | Static assets and app-specific installer scripts |
| [`profiles/`](profiles/), [`schemas/`](schemas/) | Sandbox configuration data and JSON schemas |
| [`templates/`](templates/), [`examples/`](examples/) | Templates and reference examples |
| [`docs/`](docs/) | Project documentation and test notes |
| [`scripts/`](scripts/), [`.github/workflows/`](.github/workflows/) | Validation and GitHub Pages deployment |

## Contributing and security

App manifests, useful launch actions, documentation and generator improvements are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for the contribution workflow and [report a bug](https://github.com/roryvossepoel/BuildMySandbox/issues/new?template=bug-report.yml) with the relevant logs and host architecture.

Windows Sandbox is disposable, but networking, clipboard redirection and mapped folders can create paths to the host or network. Review generated scripts and shared-folder settings before running a configuration from someone else. See the [security model](docs/security.md) and [SECURITY.md](SECURITY.md) for vulnerability reporting.

## License

Build My Sandbox is licensed under the [MIT License](LICENSE).
