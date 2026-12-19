# CLAUDE.md — `svguest_ketcher` Agent & Contributor Rules

See [`AGENTS.md`](AGENTS.md) for the complete repository map, engineering invariants, local build/test commands, and release-driven CI/Pages runbook, and [`docs/INTEGRATION.md`](docs/INTEGRATION.md) for the `postMessage` RPC protocol and offline `.plugin.js` loader interface.

Key reminders:
- **Dual-Target Build (`npm run build`)**: produces `dist-web/v3.21/` (strict `base: './'`, streaming `.wasm`, lazy `miew-3d`) and `dist-offline/svguest_ketcher.plugin.js` (single-file Base64 WASM gzip level-9 pack with `/*! ... */` Apache-2.0/NOTICE header).
- **Exact Pinning & Full Features**: exact versions only in `package.json` (`ketcher-*@3.21.0`, `indigo-ketcher@1.49.0`, `miew@0.11.1`); never pass `disableMacromoleculesEditor`; build `ketcher-react` and `ketcher-macromolecules` from `epam/ketcher@v3.21.0` with `KETCHER_MULTI_LANGUAGE_BUILD=true` (`en` + `zh-CN`).
- **Release-Driven Deployment**: `.github/workflows/deploy.yml` runs on `release: types: [published]` (+ `workflow_dispatch`) using Node 24 Actions, backfilling all 8 Release assets and deploying `dist-web/` to GitHub Pages. Ordinary pushes to `main` do not deploy Pages.
- **Compliance Gate**: preserve `/*!` and `@license` comments; fail build on GPLv3-incompatible single-licensed runtime dependencies; never imply EPAM Systems, Inc. affiliation or endorsement (Apache-2.0 Section 6).
- **Git Commit Rules (`STRICT`)**: **NEVER** add `Co-Authored-By:` or `Generated with ...` trailers to any commit message, tag message, or PR description.
