# Manual package manager test

Generated using the catalog and Toolbox generator from commit `10099cef5ab76b4368af04c674564534acbf398a`, with pako 2.2.0. Both files include WinGet, Chocolatey, Scoop and UniGetUI with the required Visual C++ and WebView2 runtimes. They enable networking and clipboard for testing, allocate 8 GB, and do not map host folders.

Use `Package-managers-test.wsb` for standard tests. Use `Package-managers-test-dns-appcontrol.wsb` only if you require the existing guest-only DNS and App Control performance fixes.

The decoded LogonCommand lengths are 24430 and 24631 characters respectively (limit 31,000). Full-catalog CI and actual execution are not yet verified.

After all steps complete, test each Open CLI button using the version and search commands. Start UniGetUI and verify that the GUI recognizes the installed managers. See [the branch test instructions](../../docs/branch-testing.md). Package licenses and source terms remain applicable. No third-party applications are automatically installed by this fixture.

**Important:** The checked-in WSB files here predate the Scoop ZIP extraction fix. Use the updated CI artifact `sandbox-manual-tests`, specifically `07-scoop.wsb` or `07-scoop-dns-appcontrol.wsb` for focused testing, and `06-package-managers*.wsb` for the integrated test.
