# svguest_ketcher

**`svguest_ketcher`** is an independent **Apache-2.0** sandboxed integration of **EPAM Ketcher (`3.21.0`)** and **Indigo (`1.49.0`)** built for **[svguest](https://www.svguest.online)**.

> **Trademark & Affiliation Notice (Apache-2.0 Section 6):** `svguest_ketcher` is an independent open-source integration maintained by Jieqiang He for `svguest` (`www.svguest.online`), and is **not affiliated with, sponsored by, or endorsed by EPAM Systems, Inc.** "Ketcher", "Indigo", and "Miew" are trademarks or product names of EPAM Systems, Inc.

## Capabilities (100% Standalone Feature Parity)
- **Small Molecules & Reactions** (`ketcher-core@3.21.0`, `ketcher-react@3.21.0`)
- **Biological Macromolecules Mode** (`ketcher-macromolecules@3.21.0`): RNA Builder, DNA, Peptides, Antisense duplex, Sequence / Snake / Flex / Circular layouts, FASTA / IDT / HELM, and micro-macro covalent connections
- **3D Molecular Viewer** (`miew@0.11.1`, `miew-react@0.11.0`, exposing `window.Miew` in both online and offline targets)
- **Full Indigo C++ WebAssembly Engine with Cairo SVG Renderer** (`ketcher-standalone@3.21.0` + `indigo-ketcher@1.49.0`): `generateImage` (SVG/PNG), Clean Up, Layout, Aromatize/Dearomatize, CIP R/S & E/Z stereochemistry, and MW/Formula calculation
- **Multi-Language UI (`en` + `zh-CN` Simplified Chinese)**: rebuilt from pinned `epam/ketcher@v3.21.0` with `KETCHER_MULTI_LANGUAGE_BUILD=true`
- **ACS Publication Defaults**: ACS-style bond/font proportions with open-source font stack `Arimo, 'Liberation Sans', sans-serif` and transparent SVG export background (Ketcher's Settings dialog remains fully accessible)

## Dual-Target Distribution Architecture
A single command (`npm run build`) builds both targets from the same TypeScript/React source:

1. **Online Streaming Build (`dist-web/v3.21/`)**
   - Uses strict relative paths (`base: './'`, `<Editor staticResourcesUrl="./" />`) so identical files work from both:
     - Primary CDN: `https://www.svguest.online/ketcher/v3.21/`
     - GitHub Pages Mirror: `https://jieqianghe.github.io/svguest_ketcher/v3.21/`
   - Emits separate binary `indigo-ketcher-1.49.0.wasm` for `WebAssembly.instantiateStreaming` and lazy-loaded Miew 3D chunks.
   - Includes `LICENSE`, `NOTICE`, `THIRD_PARTY_LICENSES.txt`, `manifest.json`, and a copy of `svguest_ketcher.plugin.js`.

2. **Unified Self-Extracting Offline Plugin (`dist-offline/svguest_ketcher.plugin.js`)**
   - Single-file HTML with Base64-inlined full render-enabled Indigo WASM worker, all JS/CSS/icons/monomers/Miew 3D, and embedded OSS license notices (`#ketcher-oss-notices`) — zero external network requests, runs inside `blob:` or `srcdoc` iframes.
   - Compressed with `zlib.gzipSync(..., { level: 9 })` and wrapped as plain-text UTF-8 JS exporting `window.__SVGUEST_KETCHER_PLUGIN__ = { version, htmlSha256, gzSha256, gzBytes, htmlBytes, gzipBase64 }`, headed by a `/*! ... */` plain-text legal block.

## `postMessage` RPC Contract
Pass `#nonce=<hex>&theme=dark|light&lang=zh|en` in the iframe hash (or send an initial `svguest:ketcher:load` handshake in `srcdoc` mode). All messages validate `nonce`:

- **Outgoing (`iframe -> parent`)**
  - `svguest:ketcher:ready` → `{ type, nonce, version, ketcherVersion, indigoVersion, mode }`
  - `svguest:ketcher:result` → `{ type, nonce, svg, ket, smiles, molfile, isMacro }`
  - `svguest:ketcher:cancel` → `{ type, nonce }`
  - `svguest:ketcher:error` → `{ type, nonce, message }`
- **Incoming (`parent -> iframe`)**
  - `svguest:ketcher:load` → `{ type, nonce, ket?, molfile?, smiles?, helm?, fasta?, editMode?: 'new' | 'edit', theme?: 'dark' | 'light', lang?: 'zh' | 'en' }`
  - `svguest:ketcher:export` → `{ type, nonce, macroExportStyle?: 'monomer' | 'chemical' }`

## Development & Verification
```bash
npm install
npm run build            # builds upstream i18n Ketcher 3.21.0, audits licenses, builds dist-web & dist-offline
npm run test:e2e         # Playwright E2E suite on both subpath-served dist-web and offline blob: plugin
npm run archive:source   # packages pinned epam/ketcher@v3.21.0 + epam/Indigo@indigo-1.49.0 source archive
```

## Licensing & Corresponding Source
- Licensed under the **Apache License, Version 2.0** (see [LICENSE](./LICENSE), [NOTICE](./NOTICE), and generated `THIRD_PARTY_LICENSES.txt`).
- An automated build-time license audit (`scripts/audit-licenses.mjs`) verifies that no bundled production dependency is single-licensed under GPLv3-incompatible terms.
- Corresponding Source archives for pinned upstream EPAM Ketcher and Indigo releases are published with each release at <https://github.com/JieqiangHe/svguest_ketcher/releases>.
