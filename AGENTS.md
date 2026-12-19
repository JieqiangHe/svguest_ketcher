# AGENTS.md — `svguest_ketcher` Engineering Guidelines

See [CLAUDE.md](./CLAUDE.md) for the complete architecture reference. Key invariants for all automated and human contributors:

1. **Dual-Target Build (`npm run build`)**:
   - `dist-web/v3.21/`: Online streaming `.wasm` build (`base: './'`, `<Editor staticResourcesUrl="./" />`, separate `.wasm`, lazy Miew 3D chunks, legal artifacts, `manifest.json`, plus copy of `svguest_ketcher.plugin.js`).
   - `dist-offline/svguest_ketcher.plugin.js`: Single-file offline HTML (Base64 inline full render-enabled Indigo WASM + all assets + Miew 3D + Macromolecules + embedded OSS notices), gzip level 9 compressed and wrapped with a plain-text `/*! ... */` Apache-2.0 / NOTICE / Section 4(b) header exporting `window.__SVGUEST_KETCHER_PLUGIN__`.
2. **Zero Feature Amputation & Exact Pinning**:
   - Pin exact npm versions in `package.json` (`"private": true`, no `^` or `~`).
   - Target Ketcher `3.21.0` and Indigo `1.49.0` with Small Molecules, Macromolecules (never pass `disableMacromoleculesEditor`), Miew 3D (`window.Miew`), full Cairo SVG WASM, and `en` + `zh-CN` UI built from `epam/ketcher@v3.21.0` with `KETCHER_MULTI_LANGUAGE_BUILD=true`.
3. **Relative Path Invariant**:
   - Must work from both `https://www.svguest.online/ketcher/v3.21/` and `https://jieqianghe.github.io/svguest_ketcher/v3.21/` (and arbitrary subpaths). Never emit root-relative (`/`) asset URLs.
4. **License Compliance Gate**:
   - Preserve `/*!` and `@license` banners during minification.
   - Fail the build on any bundled runtime dependency single-licensed under GPLv3-incompatible terms (`AFL-3.0`-only, `Apache-1.0`-only, `MPL-1.0`-only, or proprietary).
5. **Commit Hygiene (`FORBIDDEN TRAILERS`)**:
   - **NEVER** include `Co-Authored-By:` or `Generated with ...` trailers in any git commit message.
