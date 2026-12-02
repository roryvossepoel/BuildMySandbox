# Standalone WinGet test

Download `WinGet-test.wsb` and open it on a Windows machine with Windows Sandbox enabled. The configuration is self-contained and keeps a visible PowerShell window open after attempting Microsoft's WinGet bootstrap. No Node.js, host folder mapping, production website deployment, or automatic application installation is required. The clipboard is enabled to copy test output.

This test embeds the same bootstrap from `src/generator/winget.ts` at commit b65cda15aaef970e72128ab3cebad94b7851d22d, with a minimal console/logging wrapper instead of the full Toolbox. It does not test the Toolbox's Retry workflow or validate actual x64/ARM64 compatibility automatically.

After READY, try `winget --version`, `winget --info` and `winget search --id 7zip.7zip --exact --source winget`. If asked to accept a source agreement, review it first. On error, copy the message and log at `C:\SandboxToolbox\Logs\WinGet-test.log` before closing the guest.

`WinGet-test.ps1` is the exact readable script embedded in the WSB. It is intended for use inside Windows Sandbox, not execution on the host. This experimental test is not a production release.
