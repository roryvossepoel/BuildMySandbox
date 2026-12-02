# Pro design experiment

Preview route: `/pro/`. No paid tier, account, entitlement checks, new catalog or generator. The classic homepage remains the default and does not advertise the preview. The Pro entry has noindex metadata and uses its own stylesheet and an isolated last-saved configuration storage key. JSON and WSB formats remain identical; a setup can be imported and exported in either design. The Pro layout uses a navy header and compact live overview, a neutral software catalog, configuration surface, and export panel.

Test `npm run build` and `npm run test:browser`, including the shared-export and storage-isolation regression. Verify the deployed route at https://buildmysandbox.com/pro/ after publishing. The same 20-tool limit, 31,000-character command budget, dependencies, and security defaults apply. No additional downloads or third-party assets are introduced.
