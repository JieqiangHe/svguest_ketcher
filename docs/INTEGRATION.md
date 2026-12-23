# Integration, Build & Release Reference

Technical documentation for integrating `svguest_ketcher` into [svguest](https://github.com/JieqiangHe/svguest), running dual-active web deployments, building locally, and publishing releases.

## 1. Dual-Target & Dual-Active Architecture

A single command (`npm run build`) builds both distribution targets from the same React/TypeScript source (`src/`):

1. **Online Streaming Target (`dist-web/`)**
   - Built directly to `dist-web/` root with Vite `base: './'` and `<Editor staticResourcesUrl="./" />`, emitting strictly relative `./assets/` references (no hard-coded `/assets/`, `/svguest_ketcher/`, or `/v3.21/` prefixes).
   - Identical files serve dual-active from both roots without a GitHub Pages `CNAME` file (preventing forced 301 redirects from the backup mirror):
     - Primary standalone & EdgeOne origin: `https://ketcher.svguest.online/`
     - GitHub Pages backup mirror: `https://jieqianghe.github.io/svguest_ketcher/`
     - Backward-compatible copy: `dist-web/v3.21/` (`/v3.21/`)
   - Emits a separate binary `assets/indigo-ketcher-1.49.0-*.wasm` for `WebAssembly.instantiateStreaming` and a lazy-loaded `assets/miew-3d-*.js` chunk.
   - Includes `LICENSE`, `NOTICE`, `THIRD_PARTY_LICENSES.txt`, `manifest.json`, a mirror copy of `svguest_ketcher.plugin.js`, `.nojekyll`, and `_headers` (CORS header rules).

2. **Unified Offline Plugin (`dist-offline/svguest_ketcher.plugin.js`)**
   - Built with `vite-plugin-singlefile` and `ketcher-standalone` (Base64-inlined full render-enabled Indigo WASM worker) + inlined JS, CSS, icons, macromolecules monomer library, Miew 3D, `<script id="svk-storage-shim">` opaque-sandbox storage shim, and `<script type="text/plain" id="ketcher-oss-notices">`.
   - Zero external network requests; runs natively inside strict opaque `blob:` or `srcdoc` iframes (`sandbox="allow-scripts"`, without `allow-same-origin`).
   - Compressed with `zlib.gzipSync(..., { level: 9 })` and wrapped as plain-text UTF-8 JS headed by a `/*! ... */` legal block (full Apache-2.0 `LICENSE`, EPAM `NOTICE`, Apache-2.0 Sec. 4(b) modification notice, and Corresponding Source URL) exporting `window.__SVGUEST_KETCHER_PLUGIN__`.

## 2. Dual-Mode UI, Sandbox Attributes & CORS

### UI Modes

1. **Embed Mode** (activated when URL contains `embed=1` or `window.self !== window.top`):
   - Internal top bar is completely hidden (`0px` height); Ketcher occupies 100% of the viewport.
   - Ketcher's native top-right Fullscreen button (`[data-testid="fullscreen-mode-button"]`) is hidden via CSS.
   - No internal language toggle button; locale follows the host one-way via `?lang=zh|en`, `#lang=zh|en`, `load`, or `set-lang`.
   - `Cmd+Enter` / `Ctrl+Enter` triggers export to the host when no internal Ketcher dialog is open. `Esc` is never intercepted so Ketcher's native cancel-bond / return-to-select behavior remains intact.

2. **Standalone Mode** (direct browser visit to `https://ketcher.svguest.online/`):
   - Single-row `34px` plain-text graphite top bar (`#1f1f1f`, `1px solid #2e2e2e`, `24px` controls, `12px` font, `4px` radius).
   - Left: `Draw molecule`, compact `SMILES, name or CAS` input (Enter submits), and `Load`.
   - Right: `Copy SVG`, `Download SVG` (clean Cairo vector SVG with pure-white backdrop stripped, or tight-cropped Monomer SVG in Macromolecules mode), `svguest` link (`https://www.svguest.online`), and `About` modal (version, Apache-2.0, EPAM Ketcher/Indigo/Miew/Cairo credits, Releases link, and offline legal notices).

### Sandbox Attributes & URL Parameters

Mount inside a sandboxed `<iframe>` using query and/or hash parameters:

```text
https://ketcher.svguest.online/?embed=1&lang=zh#nonce=<hex>&theme=dark
```

- **Online iframe sandbox**: `sandbox="allow-scripts allow-same-origin"` (allows Ketcher Settings to persist in origin `localStorage`).
- **Offline `blob:` / `srcdoc` iframe sandbox**: works natively under strict `sandbox="allow-scripts"` (without `allow-same-origin`) via the inline `#svk-storage-shim` script placed strictly before `<script type="module">`.

| Parameter | Values | Default | Description |
| --- | --- | --- | --- |
| `embed` | `1` \| `0` | Auto (`window.self !== window.top`) | Forces headless embed mode (`1`) or standalone mode (`0`). |
| `nonce` | Random hex string (16-32 chars) | `""` | Session token required on all `postMessage` frames. In `srcdoc` mode without URL/hash nonce, the first incoming message carrying a non-empty `nonce` binds the session and triggers `ready`. |
| `lang` | `zh` \| `en` | `en` | Sets native Ketcher i18n one-way (`zh` maps to `zh-CN`). |
| `theme` | `dark` \| `light` | `dark` | Host theme hint stored on `document.documentElement.dataset.svkTheme`. |

### Dual-Active Mirror CORS Requirements

When serving `dist-web/` from `https://ketcher.svguest.online/` (Tencent EdgeOne, Cloudflare Pages, or Nginx), return `Access-Control-Allow-Origin: *` on at least `/manifest.json`, `/svguest_ketcher.plugin.js`, and legacy `/v3.21/manifest.json` + `/v3.21/svguest_ketcher.plugin.js` (matching GitHub Pages).

- **Static Pages (`_headers`)**: `npm run build` automatically emits `dist-web/_headers` covering both root paths (`/manifest.json`, `/svguest_ketcher.plugin.js`, `/assets/*`) and `/v3.21/*`.
- **Nginx example**:
  ```nginx
  location ~ ^/(?:(?:ketcher/)?v3\.21/)?(manifest\.json|svguest_ketcher\.plugin\.js|assets/.*)$ {
    add_header Access-Control-Allow-Origin "*" always;
  }
  ```
- **Verification**:
  ```bash
  curl -sI https://ketcher.svguest.online/manifest.json | grep -i access-control-allow-origin
  curl -sI https://ketcher.svguest.online/svguest_ketcher.plugin.js | grep -i access-control-allow-origin
  ```

## 3. `postMessage` RPC Contract

All incoming and outgoing messages are strictly validated against the session `nonce`. Messages with missing or mismatched `nonce` values are ignored.

### Incoming (`parent -> iframe`)

- **`svguest:ketcher:set-lang`** (also accepts short type `set-lang`):
  ```ts
  {
    type: 'svguest:ketcher:set-lang' | 'set-lang',
    nonce: string,
    lang: 'zh' | 'zh-CN' | 'en'
  }
  ```
- **`svguest:ketcher:load-query`** (also accepts short type `load-query`):
  Resolves `query` in three tiers:
  1. Built-in offline plant physiology & biochemistry SMILES table (`ABA`, `IAA`, `GA3`, `GA4`, `JA`, `JA-Ile`, `SA`, `ACC`, `Zeatin`, `tZ`, `iP`, `Brassinolide`, `Strigolactone`, `ATP`, `ADP`, `NADH`, `NADPH`, `GSH`, `Glucose`, `Sucrose`, `Fructose`, `Proline`, `Malate`, `Citrate`, plus common aliases, Chinese names, and CAS numbers) for 0ms offline loading;
  2. Local Indigo / Ketcher parsing (`SMILES`, `InChI`, `Molfile`, `KET`, `FASTA`, `HELM`, `IDT`);
  3. Online PubChem PUG REST name/CAS lookup fallback.
  ```ts
  {
    type: 'svguest:ketcher:load-query' | 'load-query',
    nonce: string,
    query: string
  }
  ```
- **`svguest:ketcher:request-export`** (also accepts `svguest:ketcher:export` and short type `request-export`):
  ```ts
  {
    type: 'svguest:ketcher:request-export' | 'svguest:ketcher:export' | 'request-export',
    nonce: string,
    macroExportStyle?: 'monomer' | 'chemical'
  }
  ```
- **`svguest:ketcher:set-theme`** (also accepts short type `set-theme`):
  ```ts
  {
    type: 'svguest:ketcher:set-theme' | 'set-theme',
    nonce: string,
    theme: 'dark' | 'light'
  }
  ```
- **`svguest:ketcher:render-batch`** (stateless batch rendering for small molecules/reactions; snapshots & restores interactive canvas for macromolecules):
  ```ts
  {
    type: 'svguest:ketcher:render-batch',
    nonce: string,
    reqId: string,
    items: Array<{
      key: string,
      smiles?: string,
      query?: string,
      molfile?: string,
      ket?: string,
      fasta?: string,
      idt?: string,
      helm?: string,
      macroExportStyle?: 'monomer' | 'chemical'
    }>
  }
  ```
- **`svguest:ketcher:load`** (lossless round-trip & legacy loader; switches automatically between Molecules and Macromolecules modes):
  ```ts
  {
    type: 'svguest:ketcher:load',
    nonce: string,
    ket?: string,
    molfile?: string,
    smiles?: string,
    helm?: string,
    fasta?: string,
    query?: string,
    editMode?: 'new' | 'edit',
    theme?: 'dark' | 'light',
    lang?: 'zh' | 'zh-CN' | 'en'
  }
  ```

### Outgoing (`iframe -> parent`)

- **`svguest:ketcher:ready`**:
  ```ts
  {
    type: 'svguest:ketcher:ready',
    nonce: string,
    version: string,
    ketcherVersion: string,
    indigoVersion: string,
    mode: 'web' | 'offline-plugin',
    capabilities?: string[] // includes 'render-batch' starting in v3.21.0-r5
  }
  ```
- **`svguest:ketcher:render-batch-result`** — response for `render-batch` (per-item errors are returned silently without UI toasts):
  ```ts
  {
    type: 'svguest:ketcher:render-batch-result',
    nonce: string,
    reqId: string,
    results: Array<{
      key: string,
      ok: boolean,
      svg?: string,
      ket?: string,
      smiles?: string,
      molfile?: string,
      isMacro?: boolean,
      source?: 'builtin' | 'indigo' | 'pubchem' | 'direct',
      matchedName?: string,
      error?: string
    }>
  }
  ```
- **`svguest:ketcher:load-status`** — progress & outcome of `load-query`:
  ```ts
  {
    type: 'svguest:ketcher:load-status',
    nonce: string,
    status: 'loading' | 'loaded' | 'error',
    ok: boolean,
    query: string,
    source?: 'builtin' | 'indigo' | 'pubchem',
    matchedName?: string,
    message?: string
  }
  ```
- **`svguest:ketcher:result`** — emitted on `request-export` / `export` or `Cmd/Ctrl + Enter` (empty canvas displays an inline toast and does not emit a result):
  ```ts
  {
    type: 'svguest:ketcher:result',
    nonce: string,
    svg: string,     // Tight-cropped WYSIWYG molecule SVG (40 u/bond, editable text; Indigo Cairo fallback) or Monomer SVG
    ket: string,     // Lossless KET JSON for data-ket round-trip re-editing
    smiles: string,  // Safely falls back to '' in Macromolecules mode
    molfile: string, // Safely falls back to '' if unavailable in Macromolecules mode
    isMacro: boolean
  }
  ```
- **`svguest:ketcher:cancel`** — `{ type: 'svguest:ketcher:cancel', nonce }`
- **`svguest:ketcher:error`** — `{ type: 'svguest:ketcher:error', nonce, message: string }`

## 4. Offline `.plugin.js` Loader Interface

Loading `svguest_ketcher.plugin.js` defines:

```ts
window.__SVGUEST_KETCHER_PLUGIN__ = {
  version: string,
  ketcherVersion: string,
  indigoVersion: string,
  htmlSha256: string,
  gzSha256: string,
  gzBytes: number,
  htmlBytes: number,
  gzipBase64: string
};
```

Browser-native unpacker (`DecompressionStream('gzip')` + `blob:` iframe, zero network requests):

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
  iframe.src = `${blobUrl}#nonce=${nonce}&embed=1&theme=${theme}&lang=${lang}`;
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
│   ├── build-all.mjs                  # Dual-target build orchestrator (dist-web/ root + v3.21/ compat + offline pack)
│   └── archive-corresponding-source.sh# Packages pinned upstream Ketcher + Indigo source tarballs
├── src/
│   ├── App.tsx                        # Dual-mode shell (0px embed / 34px standalone), Editor mount & RPC bridge
│   ├── LicenseDrawer.tsx              # Standalone About & offline legal notices modal (#ketcher-oss-notices)
│   ├── acsDefaults.ts                 # ACS publication proportions + open-source font defaults
│   ├── i18n-host.ts                   # Host UI copy & one-way Ketcher i18next bridge
│   ├── moleculeLookup.ts              # Built-in offline plant/biochemical SMILES table + Indigo/PubChem resolver
│   ├── polyfills.ts                   # Browser Buffer/process/events polyfills & early ACS opts seed
│   ├── structureLoader.ts             # Smart loader for KET, Molfile, SMILES, InChI, HELM, FASTA, IDT
│   ├── svgExport.ts                   # White-backdrop-stripped Cairo SVG & Macromolecules viewport SVG exporter
│   ├── structService.web.ts           # Streaming binaryWasm provider (dist-web)
│   ├── structService.offline.ts       # Base64-inlined WASM worker provider (dist-offline)
│   └── shims/miew-react-bridge.ts     # Lazy Miew 3D wrapper exposing window.Miew
├── tests/e2e.spec.ts                  # Playwright E2E suite (root, subpath, embed, standalone, strict offline blob)
├── vite.shared.ts                     # Shared Vite aliases, polyfills, legal comment preservation
├── vite.config.web.ts                 # Online streaming build config (outDir: dist-web)
└── vite.config.offline.ts             # Single-file offline build config
```

## 6. Local Build, Audit & Verification

Requires Node.js 22+ and npm.

```bash
npm install
npm run typecheck        # TypeScript check
npm run audit:licenses   # Audit production runtime licenses (fails on GPLv3-incompatible single licenses)
npm run build            # Build upstream i18n cache, audit licenses, emit dist-web/ & dist-offline/
npm run test:e2e         # Run headless Chromium Playwright E2E on root, subpath, standalone, and offline targets
npm run archive:source   # Package pinned upstream Corresponding Source tarball + manifest
```

Override the stamped release version locally via `SVGUEST_RELEASE_VERSION=3.21.0-r3 npm run build`.

## 7. Release Workflow

Publishing a GitHub Release (`on: release: types: [published]`, or manual `workflow_dispatch`) triggers [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) which:

1. Checks out the release tag and stamps `SVGUEST_RELEASE_VERSION` from the tag (stripping leading `v`).
2. Runs `npm ci`, `npm run typecheck`, `npm run build` (including multi-language Ketcher `3.21.0` & license audit), and `npm run test:e2e`.
3. Packages `svguest_ketcher-dist-web-v3.21.tar.gz` and the pinned Corresponding Source archive (`ketcher-3.21.0-indigo-corresponding-source.tar.gz` + `CORRESPONDING_SOURCE_MANIFEST.txt`).
4. Backfills all 8 release assets onto the published Release.
5. Synchronously deploys `dist-web/` to GitHub Pages (`https://jieqianghe.github.io/svguest_ketcher/`, with `/v3.21/` compatibility copy and zero `CNAME` file).

Ordinary pushes to `main` do not trigger GitHub Pages deployment.
