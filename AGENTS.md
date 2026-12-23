# AGENTS.md - `svguest_ketcher` Project & Operations Guide

Authoritative project map, engineering invariants, and operational runbook for human and AI contributors working in `JieqiangHe/svguest_ketcher`.

## 1. Project Overview

`svguest_ketcher` is an independent **Apache-2.0** dual-target sandboxed integration of **EPAM Ketcher `3.21.0`** and **EPAM Indigo `1.49.0`** (with Cairo SVG rendering and Miew `0.11.1` 3D viewer) built as an on-demand companion plugin for [svguest](https://github.com/JieqiangHe/svguest) (`https://www.svguest.online`), and also directly usable standalone at `https://ketcher.svguest.online/`. It is **not affiliated with or endorsed by EPAM Systems, Inc.** (Apache-2.0 Section 6).

Full integration contract and protocol schemas live in [`docs/INTEGRATION.md`](docs/INTEGRATION.md).

## 2. Repository Map

```text
.
├── .github/workflows/deploy.yml        # Release-triggered CI (Node 24 Actions): build, E2E, Release assets, orphan release branch & Pages deploy
├── docs/INTEGRATION.md                 # Complete postMessage RPC spec, .plugin.js loader, build & release guide
├── scripts/
│   ├── build-ketcher-i18n.mjs          # Clones & builds epam/ketcher@v3.21.0 with KETCHER_MULTI_LANGUAGE_BUILD=true
│   ├── audit-licenses.mjs              # Walks runtime deps, enforces GPLv3-compatibility gate, generates THIRD_PARTY_LICENSES.txt
│   ├── build-all.mjs                   # Dual-target orchestrator (dist-web/ root + v3.21/ compat + _headers/edgeone.json + dist-offline/svguest_ketcher.plugin.js)
│   └── archive-corresponding-source.sh # Downloads & archives pinned epam/ketcher@v3.21.0 + epam/Indigo@indigo-1.49.0 tarballs
├── src/
│   ├── main.tsx                        # Entry point (imports polyfills -> Ketcher CSS -> host CSS -> App)
│   ├── polyfills.ts                    # Browser polyfills (Buffer, process, events, globalThis) & pre-init ACS opts seeding
│   ├── App.tsx                         # Dual-mode shell (0px embed / 34px standalone graphite bar), Editor mount, nonce-validated RPC
│   ├── LicenseDrawer.tsx               # Standalone About & offline legal notices modal parsing #ketcher-oss-notices
│   ├── acsDefaults.ts                  # ACS publication proportions + open-source font stack (Arimo, 'Liberation Sans', sans-serif)
│   ├── i18n-host.ts                    # Plain-text host copy & one-way Ketcher i18next bridge (zh <-> zh-CN)
│   ├── batchRender.ts                  # Stateless batch molecule/reaction renderer (Indigo layout + Raphael SVG) & macro snapshot/restore
│   ├── moleculeLookup.ts               # Built-in offline plant/biochemical SMILES table + Indigo & PubChem query resolver
│   ├── structureLoader.ts              # Unified loader for KET, Molfile, SMILES, InChI, HELM, FASTA, IDT + macro round-trip
│   ├── svgExport.ts                    # Empty-canvas check, safeGetKet, WYSIWYG Raphael molecule SVG (40 u/bond, Indigo fallback) & macro viewport SVG serializer
│   ├── structService.web.ts            # Streaming binaryWasm provider (`ketcher-standalone/dist/binaryWasm`)
│   ├── structService.offline.ts        # Base64-inlined WASM worker provider (`ketcher-standalone`)
│   ├── types.ts                        # RPC message & global window TypeScript interfaces
│   ├── styles.css                      # Dual-mode CSS (0px embed hiding native fullscreen btn; 34px #1f1f1f standalone graphite bar)
│   └── shims/
│       ├── miew-react-bridge.ts        # Wraps miew-react and sets window.Miew while keeping Miew lazy-chunked in web builds
│       └── modules.d.ts                # Ambient types for virtual Vite aliases & polyfills
├── tests/e2e.spec.ts                   # Playwright E2E suite testing root, subpath, standalone bar, embed headless & offline blob plugin
├── vite.shared.ts                      # Shared Vite config: base './', multi-language aliases, Node polyfills, OSS notice injection
├── vite.config.web.ts                  # Target 1 (dist-web/ root) with streaming .wasm + lazy miew-3d chunk
├── vite.config.offline.ts              # Target 2 (vite-plugin-singlefile -> dist-offline/svguest_ketcher.plugin.js)
├── playwright.config.ts                # Headless Chromium config with SwiftShader WebGL enabled for Miew 3D
├── LICENSE                             # Apache License 2.0
├── NOTICE                              # svguest_ketcher attribution, Apache-2.0 Sec. 4(b) modification notice, upstream EPAM NOTICE
├── package.json                        # Exact pinned dependency versions ("private": true, zero ^ or ~ ranges)
└── tsconfig.json                       # Strict TypeScript config
```

Generated / cached directories (gitignored):
- `.ketcher-upstream/v3.21.0/` - cached multi-language (`en` + `zh-CN`) Rollup outputs of `ketcher-react` and `ketcher-macromolecules`.
- `dist-web/` - Target 1 static site at root (`/`) + backward-compatible `/v3.21/` mirror, `.nojekyll`, `_headers`, and `edgeone.json` (never includes `CNAME`).
- `dist-offline/` - Target 2 plugin (`svguest_ketcher.plugin.js`), `manifest.json`, legal files, `svguest_ketcher-dist-web-v3.21.tar.gz`, `CORRESPONDING_SOURCE_MANIFEST.txt`, and `ketcher-3.21.0-indigo-corresponding-source.tar.gz`.

## 3. Non-Negotiable Engineering Invariants

1. **Exact Version Pinning**: Every version in `package.json` (`dependencies`, `devDependencies`, `overrides`) MUST be exact - no `^`, `~`, or `*` ranges. `scripts/audit-licenses.mjs` enforces this and fails the build if a range is introduced.
2. **Zero Feature Amputation**:
   - Retain Small Molecules & Reactions, Biological Macromolecules (never pass `disableMacromoleculesEditor`), 3D Molecular Viewer (`window.Miew` exposed cleanly), full render-enabled Indigo WASM (`indigo-ketcher-1.49.0.wasm`), and native `en` + `zh-CN` translations.
   - Upstream npm tarballs of `ketcher-react@3.21.0` and `ketcher-macromolecules@3.21.0` are English-only; always build both from pinned `epam/ketcher@v3.21.0` with `KETCHER_MULTI_LANGUAGE_BUILD=true` via `scripts/build-ketcher-i18n.mjs`.
3. **Dual-Active Relative Path & No-CNAME Invariant (`CRITICAL`)**:
   - Identical `dist-web/` root files must run identically at `https://ketcher.svguest.online/` (root `/`), `https://jieqianghe.github.io/svguest_ketcher/` (subpath `/svguest_ketcher/`), and compatibility `/v3.21/` (verified in E2E).
   - Vite MUST keep `base: './'` and `<Editor staticResourcesUrl="./" />`. Never emit root-relative `/assets/`, `/svguest_ketcher/`, or `/v3.21/` prefixes.
   - Never add a `CNAME` file to the repository or `dist-web/`, so `github.io` stays active as a backup mirror without forced 301 redirect.
   - Emit `dist-web/_headers` returning `Access-Control-Allow-Origin: *` on root `/manifest.json`, `/svguest_ketcher.plugin.js`, `/assets/*`, and `/v3.21/*`.
  - Emit `dist-web/edgeone.json` (EdgeOne Pages rules file, Vercel-style `headers`) with the same CORS policy: `Access-Control-Allow-Origin: *` on `/*`, `/v3.21/*`, `/manifest.json`, `/svguest_ketcher.plugin.js`, `/assets/*`, and their `/v3.21/` mirrors. `Cache-Control` is `public, max-age=300` for `manifest.json`, `public, max-age=3600` for `svguest_ketcher.plugin.js`, `public, max-age=31536000, immutable` for `assets/*`, and `public, max-age=0, must-revalidate` as the HTML default. Catch-all rules are listed before resource-specific rules so the specific values win.
4. **Dual-Mode UI & Plain-Text Rule**:
   - Never use emojis or decorative icons in UI or documentation.
   - Embed mode (`embed=1` or `window.self !== window.top`): `0px` internal top bar, hide Ketcher native `[data-testid="fullscreen-mode-button"]`, no language toggle button, one-way host language sync (`?lang=`, `set-lang`), `Cmd/Ctrl+Enter` guarded against open child modals, and never intercept `Esc`.
   - Standalone mode: `34px` single-row graphite top bar (`#1f1f1f`, `1px solid #2e2e2e`, `24px` controls, `12px` font, `4px` radius, no bright blue buttons, no language toggle).
5. **Build & Runtime Gotchas Already Solved (Do Not Regress)**:
   - `ketcher-core`'s ESM build calls `require('raphael')`; keep `build.commonjsOptions: { transformMixedEsModules: true, include: [/node_modules/, /\.ketcher-upstream/] }` in both `vite.config.web.ts` and `vite.config.offline.ts`.
   - `ketcher.getSmiles()` throws synchronously in Macromolecules mode; always wrap `getSmiles()` and `getMolfile()` in `safeCallString` in `src/svgExport.ts`.
   - `ketcher.getKet()` in Ketcher 3.21.0 passes `this.editor.selection()` (`null`, not `undefined`) to `KetSerializer.serialize()`, throwing `this field is used only for serialization/deserialization` on hidden micromolecules in Macromolecules mode; clear stale structures before cross-mode switches and keep `safeGetKet()` fallback.
   - `imageResolution` in `SVGUEST_ACS_DEFAULTS` and `src/polyfills.ts` MUST be numeric `600` (not string `'600'`) to pass Ketcher 3.21 `SettingsService` JSON Schema validation.
   - Do not pass `backgroundColor: ''` to `ketcher.generateImage(ket, { outputFormat: 'svg' })`; omit `backgroundColor` and pass output through `stripSvgWhiteBackground()`.
   - Keep `<script id="svk-storage-shim">` at the top of `<head>` in `index.html` strictly before `<script type="module">` (asserted at build time in `scripts/build-all.mjs`) so `sandbox="allow-scripts"` opaque `blob:` iframes never throw `SecurityError`.
   - In `src/svgExport.ts`, never delete `.selection-area` - Ketcher's `FlexModePolymerBondRenderer` and `SnakeModePolymerBondRenderer` assign `class="selection-area"` to visible inter-monomer bond `<line>`/`<path>` elements (`data-testid="bond"`). Only strip pure transparent hit-test areas and UI overlays.
6. **License & Trademark Compliance Gate**:
   - Keep `esbuild: { legalComments: 'inline' }` so `/*!` and `@license` banners survive minification.
   - `scripts/audit-licenses.mjs` MUST pass with zero single-licensed GPLv3-incompatible dependencies.
   - Keep Apache-2.0 `LICENSE`, EPAM `NOTICE`, Apache-2.0 Sec. 4(b) modification notice, third-party inventory, and Corresponding Source link embedded in both `#ketcher-oss-notices` and the top `/*! ... */` plain-text header of `svguest_ketcher.plugin.js`.
   - Never imply EPAM Systems, Inc. affiliation or endorsement (Apache-2.0 Section 6).
7. **Commit Hygiene (`STRICT`)**:
   - NEVER include `Co-Authored-By:` or `Generated with ...` trailers in any git commit message, tag message, or PR description.

## 4. Common Local Operations

```bash
npm ci
npm run typecheck
npm run build:ketcher-i18n          # add -- --force to rebuild from scratch
npm run audit:licenses
npm run build                       # optional: SVGUEST_RELEASE_VERSION=3.21.0-r3 npm run build
npm run test:e2e
npm run archive:source
```

## 5. Release & GitHub Pages Operations

This repository deploys exclusively through GitHub Releases (ordinary pushes to `main` do not trigger GitHub Pages deployment):

- **Workflow**: `.github/workflows/deploy.yml` (`on: release: types: [published]` and `workflow_dispatch`).
- **GitHub Pages environment**: source is GitHub Actions (`build_type: workflow`), `github-pages` environment allows `main` (`branch`) and `v*` (`tag`).
- **EdgeOne static deployment branch (`release`)**: orphan branch holding only the built `dist-web/` tree (including `edgeone.json`). After the Release assets are uploaded, `deploy.yml` force-pushes a fresh parentless commit to `origin/release`; EdgeOne Pages deploys that branch with zero build to `https://ketcher.svguest.online/`, serving byte-identical Release artifacts (the svguest `KET_PIN` `gzSha256` is preserved). Never commit sources to it, never base work on it, and never add a `CNAME` file there (the custom domain is bound in the EdgeOne console).
- **Versioning convention**: `v<ketcherVersion>-r<revision>` (e.g., `v3.21.0-r3`).
- **Release checklist**:
  1. Commit and push changes to `main` after `npm run typecheck && npm run build && npm run test:e2e` pass locally.
  2. Publish a non-draft Latest Release (`gh release create v3.21.0-rN --target main --latest ...`).
  3. Verify all 8 assets uploaded and HTTP `200` on `https://jieqianghe.github.io/svguest_ketcher/manifest.json` (and `/v3.21/manifest.json`).
  4. Verify `origin/release` points to the new orphan commit and `https://ketcher.svguest.online/manifest.json` returns HTTP `200` with `Access-Control-Allow-Origin: *`.
