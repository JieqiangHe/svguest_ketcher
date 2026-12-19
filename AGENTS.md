# AGENTS.md — `svguest_ketcher` Project & Operations Guide

Authoritative project map, engineering invariants, and operational runbook for human and AI contributors working in `JieqiangHe/svguest_ketcher`.

## 1. Project Overview

`svguest_ketcher` is an independent **Apache-2.0** dual-target sandboxed integration of **EPAM Ketcher `3.21.0`** and **EPAM Indigo `1.49.0`** (with Cairo SVG rendering and Miew `0.11.1` 3D viewer) built as an on-demand companion plugin for [svguest](https://github.com/JieqiangHe/svguest) (`https://www.svguest.online`). It is **not affiliated with or endorsed by EPAM Systems, Inc.** (Apache-2.0 Section 6).

Full integration contract and protocol schemas live in [`docs/INTEGRATION.md`](docs/INTEGRATION.md).

## 2. Repository Map

```text
.
├── .github/workflows/deploy.yml        # Release-triggered CI (Node 24 Actions): build, E2E, Release assets & Pages deploy
├── docs/INTEGRATION.md                 # Complete postMessage RPC spec, .plugin.js loader, build & release guide
├── scripts/
│   ├── build-ketcher-i18n.mjs          # Clones & builds epam/ketcher@v3.21.0 with KETCHER_MULTI_LANGUAGE_BUILD=true
│   ├── audit-licenses.mjs              # Walks runtime deps, enforces GPLv3-compatibility gate, generates THIRD_PARTY_LICENSES.txt
│   ├── build-all.mjs                   # Dual-target orchestrator (dist-web/v3.21/ + dist-offline/svguest_ketcher.plugin.js + manifest.json)
│   └── archive-corresponding-source.sh # Downloads & archives pinned epam/ketcher@v3.21.0 + epam/Indigo@indigo-1.49.0 tarballs
├── src/
│   ├── main.tsx                        # Entry point (imports polyfills -> Ketcher CSS -> host CSS -> App)
│   ├── polyfills.ts                    # Browser polyfills (Buffer, process, events, globalThis) & pre-init ACS opts seeding
│   ├── App.tsx                         # Compact dark/light host bar, Editor mount, reactive macro mode hook, nonce-validated RPC
│   ├── LicenseDrawer.tsx               # Offline drawer parsing embedded <script type="text/plain" id="ketcher-oss-notices">
│   ├── acsDefaults.ts                  # ACS publication proportions + open-source font stack (Arimo, 'Liberation Sans', sans-serif)
│   ├── i18n-host.ts                    # Bilingual en/zh host copy & Ketcher i18next bridge (zh <-> zh-CN)
│   ├── structureLoader.ts              # Unified loader for KET, Molfile, SMILES, InChI, HELM, FASTA, IDT + macro round-trip
│   ├── svgExport.ts                    # Empty-canvas check, sync-safe getSmiles/getMolfile, Cairo SVG & macro viewport SVG serializer
│   ├── structService.web.ts            # Streaming binaryWasm provider (`ketcher-standalone/dist/binaryWasm`)
│   ├── structService.offline.ts        # Base64-inlined WASM worker provider (`ketcher-standalone`)
│   ├── types.ts                        # RPC message & global window TypeScript interfaces
│   ├── styles.css                      # svguest dark (#1f1f1f / #292929) & light chrome styling
│   └── shims/
│       ├── miew-react-bridge.ts        # Wraps miew-react and sets window.Miew while keeping Miew lazy-chunked in web builds
│       └── modules.d.ts                # Ambient types for virtual Vite aliases & polyfills
├── tests/e2e.spec.ts                   # Playwright E2E suite testing subpath dist-web & offline blob: plugin
├── vite.shared.ts                      # Shared Vite config: base './', multi-language aliases, Node polyfills, OSS notice injection
├── vite.config.web.ts                  # Target 1 (dist-web/v3.21/) with streaming .wasm + lazy miew-3d chunk
├── vite.config.offline.ts              # Target 2 (vite-plugin-singlefile -> dist-offline/svguest_ketcher.plugin.js)
├── playwright.config.ts                # Headless Chromium config with SwiftShader WebGL enabled for Miew 3D
├── LICENSE                             # Apache License 2.0
├── NOTICE                              # svguest_ketcher attribution, Apache-2.0 Sec. 4(b) modification notice, upstream EPAM NOTICE
├── package.json                        # Exact pinned dependency versions ("private": true, zero ^ or ~ ranges)
└── tsconfig.json                       # Strict TypeScript config
```

Generated / cached directories (gitignored):
- `.ketcher-upstream/v3.21.0/` — cached multi-language (`en` + `zh-CN`) Rollup outputs of `ketcher-react` and `ketcher-macromolecules`.
- `dist-web/` — Target 1 static site (`v3.21/`, `index.html`, `.nojekyll`).
- `dist-offline/` — Target 2 plugin (`svguest_ketcher.plugin.js`), `manifest.json`, legal files, `svguest_ketcher-dist-web-v3.21.tar.gz`, `CORRESPONDING_SOURCE_MANIFEST.txt`, and `ketcher-3.21.0-indigo-corresponding-source.tar.gz`.

## 3. Non-Negotiable Engineering Invariants

1. **Exact Version Pinning**: Every version in `package.json` (`dependencies`, `devDependencies`, `overrides`) MUST be exact — no `^`, `~`, or `*` ranges. `scripts/audit-licenses.mjs` enforces this and fails the build if a range is introduced.
2. **Zero Feature Amputation**:
   - Retain Small Molecules & Reactions, Biological Macromolecules (never pass `disableMacromoleculesEditor`), 3D Molecular Viewer (`window.Miew` exposed cleanly), full render-enabled Indigo WASM (`indigo-ketcher-1.49.0.wasm`), and native `en` + `zh-CN` (`简体中文`) translations.
   - Upstream npm tarballs of `ketcher-react@3.21.0` and `ketcher-macromolecules@3.21.0` are English-only; always build both from pinned `epam/ketcher@v3.21.0` with `KETCHER_MULTI_LANGUAGE_BUILD=true` via `scripts/build-ketcher-i18n.mjs`.
3. **Relative Path Invariant (`CRITICAL`)**:
   - Identical `dist-web/v3.21/` files must work from `https://www.svguest.online/ketcher/v3.21/`, `https://jieqianghe.github.io/svguest_ketcher/v3.21/`, and arbitrary subpaths (verified in E2E under `/subpath/v3.21/`).
   - Vite MUST keep `base: './'` and `<Editor staticResourcesUrl="./" />`. Never emit root-relative `/assets/` URLs.
4. **Build Compatibility Gotchas Already Solved (Do Not Regress)**:
   - `ketcher-core`'s ESM build calls `require('raphael')`; keep `build.commonjsOptions: { transformMixedEsModules: true, include: [/node_modules/, /\.ketcher-upstream/] }` in both `vite.config.web.ts` and `vite.config.offline.ts`.
   - `ketcher.getSmiles()` throws **synchronously** in Macromolecules mode; always wrap `getSmiles()` and `getMolfile()` in a sync+async safe helper (`safeCallString` in `src/svgExport.ts`).
   - Do **not** pass `backgroundColor: ''` to `ketcher.generateImage(ket, { outputFormat: 'svg' })`; Indigo's option manager rejects empty color strings. Omitting `backgroundColor` produces a transparent Cairo SVG.
   - Seed ACS defaults in `src/polyfills.ts` before `ketcher-react` evaluates `readSettings()` at module load time, and keep Ketcher's Settings dialog fully editable.
5. **License & Trademark Compliance Gate**:
   - Keep `esbuild: { legalComments: 'inline' }` so `/*!` and `@license` banners survive minification.
   - `scripts/audit-licenses.mjs` MUST pass with zero single-licensed GPLv3-incompatible dependencies (`AFL-3.0`-only, `Apache-1.0`-only, `MPL-1.0`-only, `UNLICENSED`, proprietary, or unknown).
   - Keep Apache-2.0 `LICENSE`, EPAM `NOTICE`, Apache-2.0 Sec. 4(b) modification notice, third-party inventory, and Corresponding Source link embedded in both `#ketcher-oss-notices` and the top `/*! ... */` plain-text header of `svguest_ketcher.plugin.js`.
   - Never imply EPAM Systems, Inc. affiliation or endorsement (Apache-2.0 Section 6).
6. **Commit Hygiene (`STRICT`)**:
   - **NEVER** include `Co-Authored-By:` or `Generated with ...` trailers in any git commit message, tag message, or PR description.

## 4. Common Local Operations

```bash
# Install exact pinned dependencies
npm ci

# Typecheck TypeScript sources
npm run typecheck

# Build or verify cached multi-language Ketcher v3.21.0 bundles (en + zh-CN)
npm run build:ketcher-i18n          # add -- --force to rebuild from scratch

# Run production license audit gate & generate THIRD_PARTY_LICENSES.txt
npm run audit:licenses

# Full dual-target build (i18n check -> license audit -> dist-web/v3.21/ -> dist-offline/svguest_ketcher.plugin.js -> manifest.json)
npm run build
# Optional version override (CI sets this automatically from release tag):
SVGUEST_RELEASE_VERSION=3.21.0-r2 npm run build

# Run Playwright E2E tests (subpath /subpath/v3.21/ streaming web + offline blob: plugin)
npm run test:e2e

# Archive exact pinned upstream Corresponding Source tarballs + CORRESPONDING_SOURCE_MANIFEST.txt
npm run archive:source
```

## 5. Release & GitHub Pages Operations

This repository deploys **exclusively through GitHub Releases** (ordinary pushes to `main` do **not** trigger GitHub Pages deployment):

- **Workflow**: `.github/workflows/deploy.yml` (`Release Assets & Deploy GitHub Pages`)
  - Triggers: `on: release: types: [published]` and `workflow_dispatch` (accepts optional `release_tag` input for manual backfill/re-deploy).
  - Permissions: `contents: write`, `pages: write`, `id-token: write`.
  - All Actions pin Node.js 24 native majors (`actions/checkout@v7`, `actions/setup-node@v7`, `actions/cache@v6`, `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5`, `actions/deploy-pages@v5`) for zero deprecation warnings.
- **GitHub Pages environment requirement**:
  - Repo Pages source MUST be **GitHub Actions** (`build_type: workflow`).
  - The `github-pages` environment MUST allow both `main` (`branch`) and `v*` (`tag`) deployment policies so `release.published` runs can deploy to Pages.
- **Versioning convention**: `v<ketcherVersion>-r<revision>` (e.g., `v3.21.0-r2`). In CI, the leading `v` is stripped and passed as `SVGUEST_RELEASE_VERSION` so `svguest:ketcher:ready`, `window.__SVGUEST_KETCHER_PLUGIN__.version`, `manifest.json`, and `CORRESPONDING_SOURCE_MANIFEST.txt` automatically match the published tag.
- **How to ship a new release**:
  1. Commit and push changes to `main` (ensure `npm run typecheck && npm run build && npm run test:e2e` pass locally).
  2. Create and publish a non-draft Latest Release on GitHub (UI: **Releases → Draft a new release → Create tag `v3.21.0-rN` → Publish release**, or CLI: `gh release create v3.21.0-rN --target main --latest --title "svguest_ketcher v3.21.0-rN" --notes "..."`).
  3. The `release.published` workflow automatically builds, audits licenses, runs Playwright E2E, backfills all 8 Release assets (`svguest_ketcher.plugin.js`, `svguest_ketcher-dist-web-v3.21.tar.gz`, `manifest.json`, `LICENSE`, `NOTICE`, `THIRD_PARTY_LICENSES.txt`, `CORRESPONDING_SOURCE_MANIFEST.txt`, `ketcher-3.21.0-indigo-corresponding-source.tar.gz`), and deploys `dist-web/` to `https://jieqianghe.github.io/svguest_ketcher/v3.21/`.
  4. Verify zero CI warnings, all 8 assets in `state: uploaded`, and HTTP `200` on `https://jieqianghe.github.io/svguest_ketcher/v3.21/manifest.json`.
