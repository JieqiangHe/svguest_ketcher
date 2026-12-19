# CLAUDE.md — `svguest_ketcher` Agent & Contributor Rules

## Repository Purpose
`svguest_ketcher` is an independent **Apache-2.0** dual-target sandboxed integration of **EPAM Ketcher `3.21.0`** and **Indigo `1.49.0`** for `svguest` (`www.svguest.online`). It is not affiliated with or endorsed by EPAM Systems, Inc. (Apache-2.0 Section 6).

## Dual-Target Architecture
Both targets are built from the same React/TypeScript source (`src/`) via `npm run build` (`scripts/build-all.mjs`):

1. **Online Streaming Target (`dist-web/v3.21/`)**:
   - Served from two different URL prefixes:
     - Primary CDN: `https://www.svguest.online/ketcher/v3.21/`
     - GitHub Pages Mirror: `https://jieqianghe.github.io/svguest_ketcher/v3.21/`
   - **Relative Path Invariant (`CRITICAL`)**: Vite MUST use `base: './'` and `<Editor staticResourcesUrl="./" ... />`. Never emit root-relative (`/assets/...`) URLs for chunks, workers, icons, or `.wasm` binaries.
   - Uses `ketcher-standalone/dist/binaryWasm` (separate `.wasm` for `WebAssembly.instantiateStreaming`) and lazy-loaded `miew` / `miew-react` 3D chunks.
   - Ships `dist-web/v3.21/index.html`, relative assets, `LICENSE`, `NOTICE`, `THIRD_PARTY_LICENSES.txt`, `manifest.json`, `svguest_ketcher.plugin.js`, plus `dist-web/index.html` and `dist-web/.nojekyll`.

2. **Unified Self-Extracting Offline Target (`dist-offline/svguest_ketcher.plugin.js`)**:
   - Built with `vite-plugin-singlefile` and `ketcher-standalone` (Base64-inlined full render-enabled Indigo WASM worker) + inlined JS, CSS, icons, macromolecules monomer library, Miew 3D, and `<script type="text/plain" id="ketcher-oss-notices">`.
   - Zero external network requests; runs inside `blob:` or `srcdoc` iframes.
   - Gzip-compressed (`zlib.gzipSync(..., { level: 9 })`) and wrapped as plain-text UTF-8 `svguest_ketcher.plugin.js` with a top `/*! ... */` legal header (full Apache-2.0 `LICENSE`, EPAM `NOTICE`, Apache-2.0 Sec. 4(b) modification notice, Corresponding Source URL) and `window.__SVGUEST_KETCHER_PLUGIN__`.
   - Copied into `dist-web/v3.21/svguest_ketcher.plugin.js`.

## Version Pinning & Multi-Language (`en` + `zh-CN`)
- Every version in `package.json` MUST be exact (no `^` or `~` ranges).
- Upstream npm dist tarballs of `ketcher-react@3.21.0` and `ketcher-macromolecules@3.21.0` omit non-English locales because `epam/ketcher` gates locales behind `KETCHER_MULTI_LANGUAGE_BUILD=true` at package build time.
- `scripts/build-ketcher-i18n.mjs` builds `ketcher-core`, `ketcher-react`, and `ketcher-macromolecules` from the pinned upstream git tag `epam/ketcher@v3.21.0` with `KETCHER_MULTI_LANGUAGE_BUILD=true`, caching the output under `.ketcher-upstream/v3.21.0/` and wiring Vite aliases so both targets ship native `en` + `zh-CN` (`简体中文`) UI translations.
- Never disable Macromolecules mode (`disableMacromoleculesEditor` MUST NOT be passed).
- Always expose `window.Miew` properly so the 3D Molecular Viewer works in both targets.

## Strict `postMessage` RPC Contract
- Parse `#nonce=<hex>&theme=dark|light&lang=zh|en` from `location.hash` (also accept initial handshake message in `srcdoc` mode).
- Validate `nonce` strictly on all incoming `svguest:ketcher:*` messages and include `nonce` on all outgoing messages:
  - Outgoing: `svguest:ketcher:ready`, `svguest:ketcher:result`, `svguest:ketcher:cancel`, `svguest:ketcher:error`
  - Incoming: `svguest:ketcher:load`, `svguest:ketcher:export`
- Always wrap `ketcher.getSmiles()` and `ketcher.getMolfile()` with `.catch(() => '')` because `getSmiles()` throws in Macromolecules mode.

## Compliance & Build Gates
- Preserve `/*!` and `@license` comments during minification.
- `scripts/audit-licenses.mjs` audits all bundled runtime dependencies and fails the build if any dependency is single-licensed under a GPLv3-incompatible license (`AFL-3.0`-only, `Apache-1.0`-only, `MPL-1.0`-only, or proprietary).
- `scripts/archive-corresponding-source.sh` packages pinned `epam/ketcher@v3.21.0` and `epam/Indigo@indigo-1.49.0` source tarballs into `dist-offline/ketcher-3.21.0-indigo-corresponding-source.tar.gz`.

## Git Commit Rules (`STRICT`)
- **NEVER** add AI `Co-Authored-By:` trailers or `Generated with ...` lines to any commit message, PR description, or code comment.
- Keep commits atomic, descriptive, and authored cleanly with no automated attribution trailers.
