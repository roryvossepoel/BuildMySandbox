<a id="build-my-sandbox"></a>

<div align="center">

[![Build My Sandbox — Pick your tools and export a Windows Sandbox configuration](docs/assets/build-my-sandbox-header.svg)](https://buildmysandbox.com/)

[![Validation](https://github.com/roryvossepoel/BuildMySandbox/actions/workflows/validate.yml/badge.svg?branch=main)](https://github.com/roryvossepoel/BuildMySandbox/actions/workflows/validate.yml)
[![Windows Sandbox](https://img.shields.io/badge/Windows-Sandbox-6558DF?labelColor=26334B)](https://buildmysandbox.com/faq.html)
[![MIT license](https://img.shields.io/badge/License-MIT-F5B849?labelColor=26334B)](LICENSE)

**[Open the builder](https://buildmysandbox.com/) · [Quick start](#quick-start) · [FAQ](https://buildmysandbox.com/faq.html) · [Changelog](https://buildmysandbox.com/changelog.html) · [Contribute](CONTRIBUTING.md)**

</div>

Build My Sandbox creates a **Windows Sandbox** configuration in your browser. Pick the tools you need,
review the generated PowerShell and open the downloaded `.wsb` file. The script downloads the tools
inside the Sandbox and the Toolbox shows when each one is ready. The builder runs without an account or installation.

[![The builder with CMTrace Open, PowerShell 7 and 7-Zip selected and WebView2 added automatically](docs/assets/builder.png)](docs/assets/builder.png)

## Quick start

Enable **Windows Sandbox** on the host first. The Sandbox needs internet access to download tools.
See the [requirements](https://buildmysandbox.com/faq.html) and [step-by-step guide](docs/getting-started.md).

1. [Open the builder](https://buildmysandbox.com/) and select **CMTrace Open** in the **Toy Box**.
   The builder adds **Microsoft Edge WebView2 Runtime** automatically.
2. Add **PowerShell 7** and **7-Zip**. Choose the memory size and review clipboard and folder sharing.
3. Under **Peek under the hood**, inspect the **WSB** and **PowerShell** previews.
   Select **Build my .WSB** and open the downloaded file.
4. In the **Toolbox**, select **Start** when CMTrace Open is ready.

> [!IMPORTANT]
> Review shared configurations before running them. Clipboard sharing can transfer data between
> the Sandbox and the host. A writable folder lets software in the Sandbox change host files.
> See the [security guide](docs/security.md).

## Inside the Sandbox

Start a tool as soon as it’s ready, even while the others are installing. If an installation fails,
select **Retry** once the previous attempt has stopped. Reopen the Toolbox from the desktop or Start menu.

This example shows a different setup with Chrome, PsExec and CMTrace Open. WebView2 appears
alongside CMTrace Open so you can check that its required runtime installed successfully.

<p align="center">
  <img src="public/toolbox-preview.svg" width="600" alt="Toolbox showing six completed steps including Chrome, PsExec, WebView2 and CMTrace Open">
</p>

<details>
<summary>Which actions appear in the Toolbox?</summary>

| Tool | Available actions |
| --- | --- |
| Chrome or Firefox | Start the browser or open a private window. |
| PsExec | Open Command Prompt or Windows PowerShell 5 as SYSTEM. Include PowerShell 7 to enable **PowerShell 7 as SYSTEM** too. |
| WinRust | Select **Open setup** to choose components after the launcher passes its SHA-256 check. |
| WebView2 and other runtimes | Follow installation progress. Dependencies without launch actions show status only. |

Use the **ⓘ** button beside a tool in the builder to check its download source, version policy,
package architecture and dependencies. Native ARM64 support varies by tool.
Browse the [application manifests](apps/) for the full catalog.

</details>

## Choose a download

| In the builder | What you get | When to use it |
| --- | --- | --- |
| **Build my .WSB** | One `.wsb` with an embedded PowerShell bootstrap | Start a configured Sandbox. |
| **Take the whole bundle** | A ZIP with the `.wsb`, `runner.ps1`, `configuration.json` and `README.txt` | Inspect the generated files separately. |
| **Export** | A JSON file with tool choices, settings, shared folders and optional fixes | Save a setup or share it with a colleague. |

**Import** accepts an exported JSON file or the bundle’s `configuration.json`. Every visit starts empty.
If browser storage is available, **Restore last setup** brings back the previous choices, including
host sharing and optional fixes.

> [!TIP]
> To pick up changes to the generator or the app catalog, import your saved configuration and
> build a fresh `.wsb`. Files you already downloaded keep their embedded scripts.

## Contribute

[Request a tool](https://github.com/roryvossepoel/BuildMySandbox/issues/new?template=tool-request.yml) ·
[Report a bug](https://github.com/roryvossepoel/BuildMySandbox/issues/new?template=bug-report.yml) ·
[Report a vulnerability](SECURITY.md)

To add a tool, start with an [existing manifest](apps/cmtrace-open.json) and the
[app schema](schemas/app.schema.json). The [contribution guide](CONTRIBUTING.md) covers
download sources, dependencies and testing.

<details>
<summary>Run the builder locally and test a change</summary>

Use **Node.js 22.12 or newer** and npm. CI runs on Node.js 22.

```bash
git clone https://github.com/roryvossepoel/BuildMySandbox.git
cd BuildMySandbox
npm ci
npm run dev
```

Open the URL printed by Vite. Run these checks before submitting a change.

```bash
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

Use `npm run preview` to serve the production build. For [manual Windows Sandbox tests](docs/branch-testing.md),
`npm run test:generate` creates files in `validation-output/manual`.
The [validation workflow](.github/workflows/validate.yml) also checks internal links and the
app catalog. A separate Windows job tests generated scripts with Windows PowerShell 5.1.

| Location | Contents |
| --- | --- |
| [apps](apps/) · [profiles](profiles/) · [schemas](schemas/) | App definitions, Sandbox profiles and JSON schemas |
| [src](src/) · [public](public/) | Browser interface, static assets and installer scripts |
| [src/generator](src/generator/) | WSB generator, PowerShell provisioning and Toolbox UI |
| [tests](tests/) · [scripts](scripts/) | Regression tests and validation tools |
| [docs](docs/) · [examples](examples/) | Guides, test notes and sample configurations |

</details>

[MIT License](LICENSE) · [Back to top](#build-my-sandbox)
