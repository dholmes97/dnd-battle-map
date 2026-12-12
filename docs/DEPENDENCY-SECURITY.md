# Dependency security policy

The release gate distinguishes the deployed dependency graph from local build and test tooling while requiring both to remain reviewed.

## Required checks

- `npm ci` must reproduce `package-lock.json` without mutation.
- `npm run audit:dependencies` requires zero advisories of any severity in production dependencies and rejects high or critical advisories anywhere in the development graph.
- A development-only low or moderate advisory may remain only when this document records its package path, reachability, compensating controls, owner, review date, and removal condition. Unrecorded exceptions are not allowed.
- Framework, RSC, image-processing, Vite, Cloudflare, and Wrangler updates are tested as one compatible toolchain. Do not update only one member when its peer contract requires the others.

## Audit on 2026-12-12

The production audit reported zero findings before and after this update. The full audit dropped from 19 findings (one critical, four high and fourteen moderate) to zero. No exceptions remain. The production dependency entries and audit thresholds are unchanged.

The lockfile now resolves [cross-spawn](https://github.com/advisories/GHSA-w3gc-668g-rf8f) 7.1.2 and [Terser](https://github.com/advisories/GHSA-6jpm-p5cq-9q44) 5.51.4 within existing ranges. Updating typescript-eslint to 8.75.0 lets the lint tooling use minimatch 11.0.12.

## Scoped overrides

Remove each override when its parent resolves a compatible patched version on its own. Recheck the resolved tree after a clean install and rerun the audits and tests.

| Parent | Locked dependency | Reason and verification |
| --- | --- | --- |
| Cloudflare Vite plugin and Miniflare | [ws](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) 8.23.2 | Both pin an older release. The shared override covers Miniflare 4 in the D1 tests and 5 in the development server. Verify both the database and multiplayer suites. |
| c8 → test-exclude | [glob](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) 14.0.9 and [minimatch](https://github.com/advisories/GHSA-c859-jr93-m5j4) 11.0.12 | The declared major versions lack fixes for all reported advisories. Check coverage file discovery and the existing per-file thresholds. |
| Vinext | @vercel/og 1.0.3 | Its Node and edge bundles include [Satori](https://github.com/advisories/GHSA-wx4j-mvgx-mqwp) 0.33.5. Updating only the standalone Satori dependency would leave the earlier code in those bundles. |
| Satori | [fflate](https://github.com/advisories/GHSA-px8p-9vwx-vf98) 0.7.5 | Satori pins 0.7.3. The override fixes the installed dependency. The prebuilt @vercel/og bundles include older inflate code but omit the affected `unzipSync` routine. |
| Drizzle Kit → @esbuild-kit/core-utils | esbuild 0.28.2 | The legacy loader requests an obsolete version. Keep the schema drift and clean-database migration tests. |
| Miniflare | Undici 7.30.1 and the project's Sharp version | These keep the direct Miniflare 4 fixtures and the separate Miniflare 5 toolchain on compatible dependencies. Retest D1, storage and image handling after changes. |

### Social-image compatibility

The VTT has no dynamic social-image route. The client and Worker builds contain no Satori or HarfBuzz renderer. A separate Node 26 ESM smoke test of `vinext/shims/og` failed when the bundled HarfBuzz loader tried to require `fs`. Recheck the upstream package and exercise `ImageResponse` in the target runtime before adding a social-image route.

### Verification

A fresh `npm ci` reproduced the lockfile byte for byte. `npm ls --all`, `npm run audit:dependencies`, the stricter `npm audit --audit-level=low`, and `npm run verify` passed. The run covered 320 Node tests, 215 component tests and 42 Chromium and WebKit tests. All 10 live API scenarios and eight Beyond20 refresh checks also passed. Audit results change over time, so repeat the checks before publishing.
