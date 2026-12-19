# Integration, Build & Release Reference

Technical documentation for integrating `svguest_ketcher` into [svguest](https://github.com/JieqiangHe/svguest), running local builds and Playwright tests, and publishing new releases.

## 1. Dual-Target Architecture

A single command (`npm run build`) builds both distribution targets from the same React/TypeScript source (`src/`):

1. **Online Streaming Target (`dist-web/v3.21/`)**
   - Built with Vite `base: './'` and `<Editor staticResourcesUrl="./" />` so identical files run from arbitrary subpaths without root-relative (`/`) requests:
     - Primary CDN: `https://www.svguest.online/ketcher/v3.21/`
     - GitHub Pages Mirror: `https://jieqianghe.github.io/svguest_ketcher/v3.21/`
   - Emits a separate binary `assets/indigo-ketcher-1.49.0-*.wasm` for `WebAssembly.instantiateStreaming` and a lazy-loaded `assets/miew-3d-*.js` chunk.
   - Includes `LICENSE`, `NOTICE`, `THIRD_PARTY_LICENSES.txt`, `manifest.json`, and a mirror copy of `svguest_ketcher.plugin.js`, plus root `dist-web/index.html` and `dist-web/.nojekyll`.

2. **Unified Offline Plugin (`dist-offline/svguest_ketcher.plugin.js`)**
   - Built with `vite-plugin-singlefile` and `ketcher-standalone` (Base64-inlined full render-enabled Indigo WASM worker) + inlined JS, CSS, icons, macromolecules monomer library, Miew 3D, and `<script type="text/plain" id="ketcher-oss-notices">`.
   - Zero external network requests; runs inside `blob:` or `srcdoc` iframes.
   - Compressed with `zlib.gzipSync(..., { level: 9 })` and wrapped as plain-text UTF-8 JS headed by a `/*! ... */` legal block (full Apache-2.0 `LICENSE`, EPAM `NOTICE`, Apache-2.0 Sec. 4(b) modification notice, and Corresponding Source URL) exporting `window.__SVGUEST_KETCHER_PLUGIN__`.

## 2. Hosting & Hash Parameters

Mount the editor inside a sandboxed `<iframe>` using either the hosted URL or an unpacked `blob:` URL with hash parameters:

```text
https://www.svguest.online/ketcher/v3.21/index.html#nonce=<hex>&theme=dark&lang=zh
```

| Parameter | Values | Default | Description |
| --- | --- | --- | --- |
| `nonce` | Random hex string (16–32 chars) | `""` | Session token required on all `postMessage` frames. In `srcdoc` mode without hash, the first incoming `svguest:ketcher:load` carrying a non-empty `nonce` binds the session and triggers `ready`. |
| `theme` | `dark` \| `light` | `dark` | Syncs host bar chrome (`#1f1f1f` / `#292929` dark or light palette). |
| `lang` | `zh` \| `en` | `en` | Switches both host bar and native Ketcher i18n (`zh` maps to `zh-CN`). |

## 3. `postMessage` RPC Contract

All incoming and outgoing messages are strictly validated against the session `nonce`. Messages with missing or mismatched `nonce` values are ignored.

### Outgoing (`iframe -> parent`)

- **`svguest:ketcher:ready`** — emitted once Ketcher, Indigo WASM, ACS defaults, and locale are initialized:
  ```ts
  {
    type: 'svguest:ketcher:ready',
    nonce: string,
    version: string,        // e.g. '3.21.0-r2'
    ketcherVersion: string, // '3.21.0'
    indigoVersion: string,  // e.g. '1.49.0.0-...'
    mode: 'web' | 'offline-plugin'
  }
  ```
- **`svguest:ketcher:result`** — emitted on **Insert into Canvas / Update Structure**, `Ctrl/Cmd + Enter`, or incoming `svguest:ketcher:export` (empty canvas shows an inline toast and does not emit a result):
  ```ts
  {
    type: 'svguest:ketcher:result',
    nonce: string,
    svg: string,     // Transparent Cairo SVG (small molecules) or tight-cropped monomer/ribbon SVG (macromolecules)
    ket: string,     // Lossless KET JSON for round-trip re-editing
    smiles: string,  // Safely falls back to '' in Macromolecules mode
    molfile: string, // Safely falls back to '' if unavailable in Macromolecules mode
    isMacro: boolean
  }
  ```
- **`svguest:ketcher:cancel`** — `{ type: 'svguest:ketcher:cancel', nonce }`
- **`svguest:ketcher:error`** — `{ type: 'svguest:ketcher:error', nonce, message: string }`

### Incoming (`parent -> iframe`)

- **`svguest:ketcher:load`** — loads a structure and/or updates host state (`ket ?? molfile ?? smiles ?? helm ?? fasta ?? ''`; macromolecule KET or FASTA automatically switches to Macromolecules mode):
  ```ts
  {
    type: 'svguest:ketcher:load',
    nonce: string,
    ket?: string,
    molfile?: string,
    smiles?: string,
    helm?: string,
    fasta?: string,
    editMode?: 'new' | 'edit',
    theme?: 'dark' | 'light',
    lang?: 'zh' | 'zh-CN' | 'en'
  }
  ```
- **`svguest:ketcher:export`** — triggers export programmatically:
  ```ts
  {
    type: 'svguest:ketcher:export',
    nonce: string,
    macroExportStyle?: 'monomer' | 'chemical'
  }
  ```

## 4. Offline `.plugin.js` Loader Interface

Loading `svguest_ketcher.plugin.js` defines:

```ts
window.__SVGUEST_KETCHER_PLUGIN__ = {
  version: string,        // e.g. '3.21.0-r2'
  ketcherVersion: string, // '3.21.0'
  indigoVersion: string,  // '1.49.0'
  htmlSha256: string,     // SHA-256 hex of decompressed single-file HTML
  gzSha256: string,       // SHA-256 hex of gzip payload bytes
  gzBytes: number,
  htmlBytes: number,
  gzipBase64: string
};
```

Minimal browser-native unpacker (`DecompressionStream('gzip')` + `blob:` iframe, zero network requests):

```ts
async function mountOfflineKetcher(
  iframe: HTMLIFrameElement,
  nonce: string,
  theme: 'dark' | 'light' = 'dark',
  lang: 'zh' | 'en' = 'zh',
): Promise<() => void> {
  const plugin = (window as unknown as { __SVGUEST_KETCHER_PLUGIN__?: any })
    .__SVGUEST_KETCHER_PLUGIN__;
  if (!plugin?.gzipBase64) throw new Error('svguest_ketcher plugin not loaded');

  const bin = atob(plugin.gzipBase64);
  const gzBytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));

  const toHex = (buf: ArrayBuffer) =>
    Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

  if (toHex(await crypto.subtle.digest('SHA-256', gzBytes)) !== plugin.gzSha256) {
    throw new Error('Plugin gzip SHA-256 mismatch');
  }

  const stream = new Response(gzBytes).body!.pipeThrough(new DecompressionStream('gzip'));
  const htmlBuf = await new Response(stream).arrayBuffer();

  if (toHex(await crypto.subtle.digest('SHA-256', htmlBuf)) !== plugin.htmlSha256) {
    throw new Error('Plugin HTML SHA-256 mismatch');
  }

  const blobUrl = URL.createObjectURL(new Blob([htmlBuf], { type: 'text/html; charset=utf-8' }));
  iframe.src = `${blobUrl}#nonce=${nonce}&theme=${theme}&lang=${lang}`;
  return () => URL.revokeObjectURL(blobUrl);
}
```

## 5. Repository Structure

```text
.
├── .github/workflows/deploy.yml       # Release-driven build, E2E, asset upload & Pages deploy
├── docs/INTEGRATION.md                # This reference
├── scripts/
│   ├── build-ketcher-i18n.mjs         # Builds epam/ketcher@v3.21.0 with KETCHER_MULTI_LANGUAGE_BUILD=true
│   ├── audit-licenses.mjs             # GPLv3-compatibility audit gate & THIRD_PARTY_LICENSES.txt generator
│   ├── build-all.mjs                  # Dual-target build orchestrator & size telemetry
│   └── archive-corresponding-source.sh# Packages pinned upstream Ketcher + Indigo source tarballs
├── src/
│   ├── App.tsx                        # Host chrome, Editor mount, mode sync & postMessage RPC bridge
│   ├── LicenseDrawer.tsx              # Embedded offline license/notice drawer (#ketcher-oss-notices)
│   ├── acsDefaults.ts                 # ACS publication proportions + open-source font defaults
│   ├── i18n-host.ts                   # Bilingual host UI strings & Ketcher i18next bridge
│   ├── polyfills.ts                   # Browser Buffer/process/events polyfills & early ACS opts seed
│   ├── structureLoader.ts             # Smart loader for KET, Molfile, SMILES, InChI, HELM, FASTA
│   ├── svgExport.ts                   # Cairo SVG & Macromolecules tight-cropped viewport SVG exporter
│   ├── structService.web.ts           # Streaming binaryWasm provider (dist-web)
│   ├── structService.offline.ts       # Base64-inlined WASM worker provider (dist-offline)
│   └── shims/miew-react-bridge.ts     # Lazy Miew 3D wrapper exposing window.Miew
├── tests/e2e.spec.ts                  # Playwright E2E suite for both subpath web & offline blob targets
├── vite.shared.ts                     # Shared Vite aliases, polyfills, legal comment preservation
├── vite.config.web.ts                 # Online streaming build config
└── vite.config.offline.ts             # Single-file offline build config
```

## 6. Local Build, Audit & Verification

Requires Node.js 22+ and npm.

```bash
npm install
npm run typecheck        # TypeScript check
npm run audit:licenses   # Audit production runtime licenses (fails on GPLv3-incompatible single licenses)
npm run build            # Build upstream i18n cache, audit licenses, emit dist-web/ & dist-offline/
npm run test:e2e         # Run headless Chromium Playwright E2E on both subpath web & offline blob targets
npm run archive:source   # Package pinned upstream Corresponding Source tarball + manifest
```

Override the stamped release version locally via `SVGUEST_RELEASE_VERSION=3.21.0-r2 npm run build`.

## 7. Release Workflow

Publishing a GitHub Release (`on: release: types: [published]`, or manual `workflow_dispatch`) triggers [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) which:

1. Checks out the release tag and stamps `SVGUEST_RELEASE_VERSION` from the tag (stripping leading `v`).
2. Runs `npm ci`, `npm run typecheck`, `npm run build` (including multi-language Ketcher `3.21.0` & license audit), and `npm run test:e2e`.
3. Packages `svguest_ketcher-dist-web-v3.21.tar.gz` and the pinned Corresponding Source archive (`ketcher-3.21.0-indigo-corresponding-source.tar.gz` + `CORRESPONDING_SOURCE_MANIFEST.txt`).
4. Backfills all 8 release assets (`svguest_ketcher.plugin.js`, `svguest_ketcher-dist-web-v3.21.tar.gz`, `manifest.json`, `LICENSE`, `NOTICE`, `THIRD_PARTY_LICENSES.txt`, `CORRESPONDING_SOURCE_MANIFEST.txt`, `ketcher-3.21.0-indigo-corresponding-source.tar.gz`) directly onto the published Release.
5. Synchronously deploys `dist-web/` to GitHub Pages (`https://jieqianghe.github.io/svguest_ketcher/v3.21/`).

Ordinary pushes to `main` do not trigger GitHub Pages deployment.
