# Getting started with Build My Sandbox

[Open the builder](https://buildmysandbox.com/) · [FAQ and requirements](https://buildmysandbox.com/faq.html) · [Security guide](security.md)

Build My Sandbox generates a Windows Sandbox configuration and PowerShell script locally
in your browser. To run the configuration, enable Windows Sandbox on the host. The guest
needs internet access to download the selected tools.

## Build a first Sandbox

1. In the **Toy Box**, select **CMTrace Open**. The builder adds **Microsoft Edge WebView2 Runtime**
   automatically. Use the information button next to a tool to check its source, version and package architecture.
2. Add **PowerShell 7** and **7-Zip**. Choose the memory size. For the first run, leave
   clipboard sharing, mapped folders and optional fixes off.
3. Under **Peek under the hood**, review both the **WSB** and **PowerShell** previews.
4. Select **Build my .WSB** and open the downloaded file on the Windows host.
5. The **Build My Sandbox Toolbox** opens in the guest. Follow each tool from **Pending** to
   **Working** and **Ready**. Select **Start** beside CMTrace Open. WebView2 is a runtime
   dependency and shows only its status.

If a tool shows **Failed**, check its error and the guest log at
`C:\SandboxToolbox\Logs\BuildMySandbox.log`. Correct the cause and choose **Retry** once
the previous attempt has stopped. Reopen the Toolbox from the desktop or Start menu.

## Save or share a setup

**Export** saves your choices as JSON. Use **Import** to load that file in the builder.
A new visit starts empty. If browser storage is available, **Restore last setup** restores
the previous choices, including host sharing and optional fixes. Review those settings
before opening a new Sandbox.

**Take the whole bundle** downloads a ZIP containing four files.

| File | Purpose |
| --- | --- |
| `My-Sandbox.wsb` | Starts Windows Sandbox with the embedded provisioning script. The filename follows the profile name. |
| `runner.ps1` | A readable copy of the script. Editing this copy leaves the embedded version unchanged. |
| `configuration.json` | The same settings as **Export**. Extract this file to import the setup later. |
| `README.txt` | A short summary of the generated bundle. |

To use a newer generator or app catalog, import the saved JSON and build a fresh `.wsb`.
For details on [profiles](../profiles/) and [application manifests](../apps/), see the
[contribution guide](../CONTRIBUTING.md).
