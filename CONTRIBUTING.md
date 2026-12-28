# Contributing to Build My Sandbox

[Request a tool](https://github.com/roryvossepoel/BuildMySandbox/issues/new?template=tool-request.yml) · [Report a bug](https://github.com/roryvossepoel/BuildMySandbox/issues/new?template=bug-report.yml) · [Report a vulnerability](SECURITY.md)

Contributions can improve the tool catalog, Sandbox profiles, builder, generated scripts,
documentation or tests. Start with the [getting started guide](docs/getting-started.md)
to see how a tool moves from the Toy Box to the Toolbox.

## Add a tool or profile

1. Use [CMTrace Open](apps/cmtrace-open.json) as a manifest example. Put the new file in
   `apps/<id>.json` and check it against the [app schema](schemas/app.schema.json).
2. Link to the official publisher or release. Prefer a stable evergreen URL when available.
   For a pinned release, include its version and channel. Record the package architecture
   separately from the supported host architectures.
3. Describe the install method, silent arguments where applicable, a reliable detection
   check and any required dependencies. Include at least one launch or folder action
   for selectable tools. Mark a runtime that only other tools need with `ui.dependencyOnly`.
4. For a reusable setup, add a focused [profile](profiles/) under `profiles/<id>.json`.
   Follow the [profile schema](schemas/profile.schema.json) and use existing app IDs.

Keep third-party downloads at their source. Only redistribute binaries with explicit permission.
Never commit credentials, secrets, tokens or private download URLs.

## Test a change

Use Node.js 22.12 or newer and npm. From the repository root, run `npm ci` and
`npm run dev` to open a local builder. Vite prints its address in the terminal.

```bash
npm run check
npm test
npm run build
python3 scripts/check_internal_links.py
python3 scripts/validate_catalog.py
```

For browser changes, install Chromium once with `npx playwright install chromium` and run
`npm run test:browser`. For provisioning changes, use `npm run test:generate` and the
[manual test guide](docs/branch-testing.md). Review generated PowerShell and host sharing
before opening a configuration. Scripts can run elevated inside the Sandbox.

## Submit a pull request

Keep each change focused. Explain what changed, how to reproduce it and which checks passed.
For a tool or installer, include the Windows build, host architecture and actual launch result
where tested. Mention any untested architectures, dependencies or known limitations.
Remove sensitive information from logs and screenshots before sharing them.
