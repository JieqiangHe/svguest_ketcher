import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, type Frame, type Page } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_WEB_ROOT = path.join(ROOT, 'dist-web');
const DIST_WEB_COMPAT = path.join(DIST_WEB_ROOT, 'v3.21');
const DIST_OFFLINE = path.join(ROOT, 'dist-offline');
const PLUGIN_FILE = path.join(DIST_OFFLINE, 'svguest_ketcher.plugin.js');
const EXPECTED_RELEASE_VERSION = process.env.SVGUEST_RELEASE_VERSION || '3.21.0-r5';

const ASPIRIN_SMILES = 'CC(=O)Oc1ccccc1C(=O)O';
const PEPTIDE_FASTA = '>Peptide1\nACDEF';
const RNA_HELM = 'RNA1{R(A)P.R(C)P.R(G)P.R(U)}$$$$';

const REQUIRED_OFFLINE_MOLECULES = [
  'ABA',
  'IAA',
  'GA3',
  'GA4',
  'JA',
  'JA-Ile',
  'SA',
  'ACC',
  'Zeatin',
  'tZ',
  'iP',
  'Brassinolide',
  'Strigolactone',
  'ATP',
  'ADP',
  'NADH',
  'NADPH',
  'GSH',
  'Glucose',
  'Sucrose',
  'Fructose',
  'Proline',
  'Malate',
  'Citrate',
];

interface RecordedBatchItemResult {
  key: string;
  ok: boolean;
  svg?: string;
  ket?: string;
  smiles?: string;
  molfile?: string;
  isMacro?: boolean;
  source?: string;
  matchedName?: string;
  error?: string;
}

interface RecordedMessage {
  type: string;
  nonce?: string;
  version?: string;
  ketcherVersion?: string;
  indigoVersion?: string;
  mode?: string;
  capabilities?: string[];
  reqId?: string;
  results?: RecordedBatchItemResult[];
  svg?: string;
  ket?: string;
  smiles?: string;
  molfile?: string;
  isMacro?: boolean;
  message?: string;
  status?: string;
  ok?: boolean;
  query?: string;
  source?: string;
  matchedName?: string;
}

function getContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.html':
      return 'text/html; charset=utf-8';
    case '.js':
    case '.mjs':
      return 'application/javascript; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.wasm':
      return 'application/wasm';
    case '.json':
      return 'application/json; charset=utf-8';
    case '.svg':
      return 'image/svg+xml';
    case '.png':
      return 'image/png';
    case '.txt':
      return 'text/plain; charset=utf-8';
    default:
      return 'application/octet-stream';
  }
}

function buildEmbedHarnessHtml(iframeSrc: string, sandboxAttr: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>svguest embed test harness</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
    iframe { width: 100vw; height: 100vh; border: 0; display: block; }
  </style>
</head>
<body>
  <iframe id="ketcher-frame" sandbox="${sandboxAttr}" src="${iframeSrc}"></iframe>
  <script>
    window.__messages = [];
    window.addEventListener('message', (event) => {
      if (event.data && typeof event.data === 'object') {
        window.__messages.push(event.data);
      }
    });
    window.__sendToIframe = (msg) => {
      const iframe = document.getElementById('ketcher-frame');
      iframe.contentWindow.postMessage(msg, '*');
    };
  </script>
</body>
</html>`;
}

function buildOfflineHarnessHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>svguest offline blob harness</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
    iframe { width: 100vw; height: 100vh; border: 0; display: block; }
  </style>
</head>
<body>
  <iframe id="ketcher-frame" sandbox="allow-scripts"></iframe>
  <script src="/plugin/svguest_ketcher.plugin.js"></script>
  <script>
    window.__messages = [];
    window.addEventListener('message', (event) => {
      if (event.data && typeof event.data === 'object') {
        window.__messages.push(event.data);
      }
    });
    window.__sendToIframe = (msg) => {
      const iframe = document.getElementById('ketcher-frame');
      iframe.contentWindow.postMessage(msg, '*');
    };
    window.__unpackAndMountOffline = async (hash) => {
      const plugin = window.__SVGUEST_KETCHER_PLUGIN__;
      if (!plugin || !plugin.gzipBase64) {
        throw new Error('Missing window.__SVGUEST_KETCHER_PLUGIN__');
      }
      const bin = atob(plugin.gzipBase64);
      const gzBytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const toHex = (buf) =>
        Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

      const gzDigest = toHex(await crypto.subtle.digest('SHA-256', gzBytes));
      if (gzDigest !== plugin.gzSha256) {
        throw new Error('gzSha256 mismatch: ' + gzDigest + ' vs ' + plugin.gzSha256);
      }

      const stream = new Response(gzBytes).body.pipeThrough(new DecompressionStream('gzip'));
      const htmlBuf = await new Response(stream).arrayBuffer();

      const htmlDigest = toHex(await crypto.subtle.digest('SHA-256', htmlBuf));
      if (htmlDigest !== plugin.htmlSha256) {
        throw new Error('htmlSha256 mismatch: ' + htmlDigest + ' vs ' + plugin.htmlSha256);
      }

      const blob = new Blob([htmlBuf], { type: 'text/html; charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const iframe = document.getElementById('ketcher-frame');
      iframe.src = blobUrl + hash;
      return {
        version: plugin.version,
        gzBytes: plugin.gzBytes,
        htmlBytes: plugin.htmlBytes,
        gzShaVerified: true,
        htmlShaVerified: true,
      };
    };
  </script>
</body>
</html>`;
}

function startStaticServer(): Promise<{
  server: http.Server;
  baseUrl: string;
  requestLog: string[];
}> {
  return new Promise((resolve) => {
    const requestLog: string[] = [];

    const serveStaticFile = (res: http.ServerResponse, fullPath: string) => {
      let target = fullPath;
      if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
        target = path.join(target, 'index.html');
      }
      if (fs.existsSync(target) && fs.statSync(target).isFile()) {
        res.writeHead(200, { 'Content-Type': getContentType(target) });
        fs.createReadStream(target).pipe(res);
        return true;
      }
      return false;
    };

    const server = http.createServer((req, res) => {
      const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(urlObj.pathname);
      requestLog.push(pathname);

      if (pathname === '/harness-embed.html') {
        const iframeSrc = urlObj.searchParams.get('src') || '/svguest_ketcher/?embed=1&lang=en';
        const html = buildEmbedHarnessHtml(
          iframeSrc,
          'allow-scripts allow-same-origin',
        );
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      if (pathname === '/harness-offline.html') {
        const html = buildOfflineHarnessHtml();
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      if (pathname === '/plugin/svguest_ketcher.plugin.js') {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
        });
        fs.createReadStream(PLUGIN_FILE).pipe(res);
        return;
      }

      // Mount dist-web/ under GitHub Pages subpath `/svguest_ketcher/` to prove dual-origin relative `./`
      if (pathname === '/svguest_ketcher' || pathname.startsWith('/svguest_ketcher/')) {
        const rel = pathname.replace(/^\/svguest_ketcher\/?/, '') || 'index.html';
        const full = path.resolve(DIST_WEB_ROOT, rel);
        if (full.startsWith(DIST_WEB_ROOT) && serveStaticFile(res, full)) {
          return;
        }
      }

      // Serve dist-web/ directly at root `/` (matches https://ketcher.svguest.online/ and /v3.21/)
      const rootRel = pathname.replace(/^\/+/, '') || 'index.html';
      const rootFull = path.resolve(DIST_WEB_ROOT, rootRel);
      if (rootFull.startsWith(DIST_WEB_ROOT) && serveStaticFile(res, rootFull)) {
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end(`Not found: ${pathname}`);
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        throw new Error('Failed to bind local test server');
      }
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        requestLog,
      });
    });
  });
}

async function waitForMessage(
  page: Page,
  type: string,
  fromIndex = 0,
  timeout = 45_000,
): Promise<{ msg: RecordedMessage; index: number }> {
  const handle = await page.waitForFunction(
    ({ targetType, startIdx }) => {
      const list = (window as unknown as { __messages?: RecordedMessage[] }).__messages || [];
      for (let i = startIdx; i < list.length; i += 1) {
        if (list[i] && list[i].type === targetType) {
          return { msg: list[i], index: i };
        }
      }
      return null;
    },
    { targetType: type, startIdx: fromIndex },
    { timeout },
  );
  return (await handle.jsonValue()) as { msg: RecordedMessage; index: number };
}

async function getMessageCount(page: Page): Promise<number> {
  return page.evaluate(
    () => ((window as unknown as { __messages?: unknown[] }).__messages || []).length,
  );
}

async function getEditorFrame(page: Page): Promise<Frame> {
  const iframeHandle = await page.locator('#ketcher-frame').elementHandle();
  if (!iframeHandle) throw new Error('Missing #ketcher-frame');
  const frame = await iframeHandle.contentFrame();
  if (!frame) throw new Error('Unable to access iframe contentFrame');
  return frame;
}

async function inspectCleanMoleculeSvg(page: Page, svgString: string): Promise<{
  hasSvgRoot: boolean;
  hasWhiteBackdropRect: boolean;
  vectorElements: number;
  textElements: number;
  textContents: string[];
  mainFontSize: number | null;
  subFontSize: number | null;
  hasLegacyFontAttr: boolean;
  hasDesc: boolean;
  hasLayerSentinel: boolean;
  hasSelectionHalo: boolean;
}> {
  return page.evaluate((rawSvg) => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
    const root = doc.documentElement;
    const hasSvgRoot = Boolean(root && root.tagName.toLowerCase() === 'svg');
    const vb = (root?.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const canvasW = vb.length === 4 ? vb[2] : parseFloat(root?.getAttribute('width') || '0');
    const canvasH = vb.length === 4 ? vb[3] : parseFloat(root?.getAttribute('height') || '0');

    const getProp = (el: Element, prop: string) => {
      const style = el.getAttribute('style') || '';
      const m = style.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i'));
      return (m ? m[1] : el.getAttribute(prop) || '').trim().toLowerCase().replace(/\s+/g, '');
    };
    const isWhite = (v: string) =>
      v === '#fff' ||
      v === '#ffffff' ||
      v === 'white' ||
      v === 'rgb(255,255,255)' ||
      v === 'rgb(100%,100%,100%)';

    let hasWhiteBackdropRect = false;
    let hasLayerSentinel = false;
    root.querySelectorAll('rect').forEach((r) => {
      if (/\b[a-z]+layer\b/i.test(r.getAttribute('class') || '')) {
        hasLayerSentinel = true;
      }
      if (r.closest('defs, clipPath, mask')) return;
      const fill = getProp(r, 'fill');
      if (!isWhite(fill)) return;
      const rw = parseFloat(r.getAttribute('width') || '0');
      const rh = parseFloat(r.getAttribute('height') || '0');
      if (
        (r.getAttribute('width') === '100%' && r.getAttribute('height') === '100%') ||
        (canvasW > 0 && canvasH > 0 && rw >= canvasW * 0.95 && rh >= canvasH * 0.95)
      ) {
        hasWhiteBackdropRect = true;
      }
    });

    const texts = Array.from(root.querySelectorAll('text'));
    const textContents = texts.map((t) => (t.textContent || '').trim()).filter(Boolean);
    let mainFontSize: number | null = null;
    let subFontSize: number | null = null;
    for (const t of texts) {
      const txt = (t.textContent || '').trim();
      const fs = parseFloat(getProp(t, 'font-size'));
      if (!Number.isFinite(fs) || fs <= 0) continue;
      if (/^[A-Z]$/.test(txt) && mainFontSize === null) {
        mainFontSize = fs;
      } else if (/^\d+$/.test(txt) && subFontSize === null) {
        subFontSize = fs;
      }
    }

    const hasLegacyFontAttr = Boolean(root.querySelector('[font]'));
    const hasDesc = Boolean(root.querySelector('desc'));
    const hasSelectionHalo = Array.from(root.querySelectorAll('*')).some((el) => {
      const f = getProp(el, 'fill');
      const s = getProp(el, 'stroke');
      return f === '#57ff8f' || s === '#57ff8f' || f === 'rgb(87,255,143)';
    });

    const vectorElements = root.querySelectorAll('path, line, polygon, polyline, text, use').length;
    return {
      hasSvgRoot,
      hasWhiteBackdropRect,
      vectorElements,
      textElements: texts.length,
      textContents,
      mainFontSize,
      subFontSize,
      hasLegacyFontAttr,
      hasDesc,
      hasLayerSentinel,
      hasSelectionHalo,
    };
  }, svgString);
}

async function inspectExportedMacroSvg(page: Page, svgString: string): Promise<{
  visibleBonds: number;
  bondElementsCount: number;
  transparentHitAreas: number;
  hasBlinking: boolean;
  hasSelectionRect: boolean;
  hasDynamicElement: boolean;
}> {
  return page.evaluate((rawSvg) => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
    const root = doc.documentElement;
    const isInvisible = (val: string) => {
      const v = val.trim().toLowerCase();
      if (!v || v === 'none' || v === 'transparent') return true;
      const m = v.match(/^(?:rgba|hsla)\(\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*([0-9.]+)\s*\)$/);
      return Boolean(m && parseFloat(m[1]) === 0);
    };
    const getProp = (el: Element, prop: string) => {
      const style = el.getAttribute('style') || '';
      const m = style.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i'));
      if (m) return m[1].trim();
      return (el.getAttribute(prop) || '').trim();
    };

    let visibleBonds = 0;
    let bondElementsCount = 0;
    let transparentHitAreas = 0;

    root.querySelectorAll('line, path, polyline, circle').forEach((el) => {
      if (el.closest('defs, clipPath, mask, symbol')) return;
      const tag = el.tagName.toLowerCase();
      const stroke = getProp(el, 'stroke');
      const fill = getProp(el, 'fill');
      const hasVisibleStroke = !isInvisible(stroke);
      const hasVisibleFill = !isInvisible(fill);

      if (el.getAttribute('data-testid') === 'bond') {
        bondElementsCount += 1;
        if (hasVisibleStroke) visibleBonds += 1;
      }

      if (tag === 'line' && !hasVisibleStroke) {
        transparentHitAreas += 1;
      } else if ((tag === 'path' || tag === 'polyline') && !hasVisibleStroke && !hasVisibleFill) {
        transparentHitAreas += 1;
      } else if (tag === 'circle' && !hasVisibleStroke && !hasVisibleFill) {
        transparentHitAreas += 1;
      }
    });

    return {
      visibleBonds,
      bondElementsCount,
      transparentHitAreas,
      hasBlinking: Boolean(root.querySelector('.blinking')),
      hasSelectionRect: Boolean(root.querySelector('#rectangle-selection-area')),
      hasDynamicElement: Boolean(root.querySelector('.dynamic-element')),
    };
  }, svgString);
}

async function runEmbedModeVerification(
  page: Page,
  frame: Frame,
  nonce: string,
  expectedMode: 'web' | 'offline-plugin',
  initialLang: 'en' | 'zh',
) {
  // 1. Wait for svguest:ketcher:ready
  const ready = await waitForMessage(page, 'svguest:ketcher:ready', 0, 60_000);
  expect(ready.msg.nonce).toBe(nonce);
  expect(ready.msg.version).toBe(EXPECTED_RELEASE_VERSION);
  expect(ready.msg.ketcherVersion).toBe('3.21.0');
  expect(ready.msg.mode).toBe(expectedMode);
  expect(ready.msg.indigoVersion).toBeTruthy();
  expect(ready.msg.capabilities).toEqual(expect.arrayContaining(['render-batch']));

  // 1b. Verify set-theme updates root dataset attribute
  await page.evaluate(
    (n) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:set-theme',
        nonce: n,
        theme: 'light',
      }),
    nonce,
  );
  await expect
    .poll(() => frame.evaluate(() => document.documentElement.dataset.svkTheme), { timeout: 5_000 })
    .toBe('light');
  await page.evaluate(
    (n) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:set-theme',
        nonce: n,
        theme: 'dark',
      }),
    nonce,
  );
  await expect
    .poll(() => frame.evaluate(() => document.documentElement.dataset.svkTheme), { timeout: 5_000 })
    .toBe('dark');

  // 2. Verify headless embed mode: 0px internal top bar, no language toggle, hidden native Fullscreen button
  await expect(frame.getByTestId('svk-shell')).toHaveAttribute('data-mode', 'embed');
  await expect(frame.getByTestId('svk-standalone-bar')).toHaveCount(0);
  const layoutCheck = await frame.evaluate(() => {
    const stage = document.querySelector('[data-testid="svk-editor-stage"]') as HTMLElement | null;
    const fullscreenBtn = document.querySelector('[data-testid="fullscreen-mode-button"]') as HTMLElement | null;
    return {
      stageTop: stage ? stage.getBoundingClientRect().top : -1,
      stageHeight: stage ? stage.getBoundingClientRect().height : 0,
      viewportHeight: window.innerHeight,
      fullscreenDisplay: fullscreenBtn ? window.getComputedStyle(fullscreenBtn).display : 'missing',
    };
  });
  expect(layoutCheck.stageTop).toBe(0);
  expect(layoutCheck.stageHeight).toBe(layoutCheck.viewportHeight);
  expect(layoutCheck.fullscreenDisplay).toBe('none');

  // 3. Verify one-way set-lang message switches native Ketcher locale (zh <-> en)
  const expectedInitialLocale = initialLang === 'zh' ? 'zh-CN' : 'en';
  await expect
    .poll(() => frame.evaluate(() => document.documentElement.lang), { timeout: 10_000 })
    .toBe(expectedInitialLocale);

  const toggledLang = initialLang === 'zh' ? 'en' : 'zh';
  await page.evaluate(
    ({ n, nextLang }) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:set-lang',
        nonce: n,
        lang: nextLang,
      }),
    { n: nonce, nextLang: toggledLang },
  );
  await expect
    .poll(() => frame.evaluate(() => document.documentElement.lang), { timeout: 10_000 })
    .toBe(toggledLang === 'zh' ? 'zh-CN' : 'en');

  // Also test short message type 'set-lang' back to Chinese and confirm native Chinese tooltip
  await page.evaluate(
    (n) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'set-lang',
        nonce: n,
        lang: 'zh',
      }),
    nonce,
  );
  await expect
    .poll(
      () =>
        frame.evaluate(() => {
          const btns = Array.from(document.querySelectorAll('button[title]'));
          return btns.some((b) => /[\u4e00-\u9fff]/.test(b.getAttribute('title') || ''));
        }),
      { timeout: 15_000 },
    )
    .toBe(true);

  // Switch back to en for deterministic toolbar checks
  await page.evaluate(
    (n) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:set-lang',
        nonce: n,
        lang: 'en',
      }),
    nonce,
  );

  // 4. Verify nonce enforcement: wrong nonce load-query & request-export must be ignored
  const countBeforeBadNonce = await getMessageCount(page);
  await page.evaluate(() => {
    const send = (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe;
    send({ type: 'svguest:ketcher:load-query', nonce: 'wrong-nonce', query: 'ABA' });
    send({ type: 'svguest:ketcher:request-export', nonce: 'wrong-nonce' });
  });
  await page.waitForTimeout(250);
  expect(await getMessageCount(page)).toBe(countBeforeBadNonce);

  // 5. Verify built-in offline `load-query` ("ABA") loads 0ms offline -> emits load-status -> clean SVG via request-export
  const idxBeforeAba = await getMessageCount(page);
  await page.evaluate(
    (n) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:load-query',
        nonce: n,
        query: 'ABA',
      }),
    nonce,
  );
  const abaLoadedStatus = await page.waitForFunction(
    (startIdx) => {
      const list = (window as unknown as { __messages?: RecordedMessage[] }).__messages || [];
      for (let i = startIdx; i < list.length; i += 1) {
        if (list[i]?.type === 'svguest:ketcher:load-status' && list[i]?.status === 'loaded') {
          return list[i];
        }
      }
      return null;
    },
    idxBeforeAba,
    { timeout: 20_000 },
  );
  const abaStatusVal = (await abaLoadedStatus.jsonValue()) as RecordedMessage;
  expect(abaStatusVal.ok).toBe(true);
  expect(abaStatusVal.source).toBe('builtin');
  expect(abaStatusVal.matchedName).toContain('ABA');

  // Select all atoms on canvas before export to verify zero selection halos leak into SVG
  await frame.evaluate(() => {
    const ed = window.ketcher?.editor as unknown as {
      selection?: (arg: string) => void;
    };
    ed?.selection?.('all');
  });

  const idxBeforeAbaExport = await getMessageCount(page);
  await page.evaluate(
    (n) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:request-export',
        nonce: n,
      }),
    nonce,
  );
  const abaExport = await waitForMessage(page, 'svguest:ketcher:result', idxBeforeAbaExport);
  expect(abaExport.msg.isMacro).toBe(false);
  expect(abaExport.msg.ket).toContain('"atoms"');
  expect(abaExport.msg.smiles && abaExport.msg.smiles.length).toBeGreaterThan(10);
  const abaSvgCheck = await inspectCleanMoleculeSvg(page, abaExport.msg.svg!);
  expect(abaSvgCheck.hasSvgRoot).toBe(true);
  expect(abaSvgCheck.hasWhiteBackdropRect).toBe(false);
  expect(abaSvgCheck.vectorElements).toBeGreaterThan(15);
  expect(abaSvgCheck.textElements).toBeGreaterThanOrEqual(10);
  expect(abaSvgCheck.textContents.some((t) => /^(?:chiral|abs)$/i.test(t))).toBe(false);
  expect(abaSvgCheck.mainFontSize).not.toBeNull();
  expect(abaSvgCheck.subFontSize).not.toBeNull();
  expect(abaSvgCheck.subFontSize!).toBeLessThan(abaSvgCheck.mainFontSize! * 0.85);
  expect(abaSvgCheck.hasLegacyFontAttr).toBe(false);
  expect(abaSvgCheck.hasDesc).toBe(false);
  expect(abaSvgCheck.hasLayerSentinel).toBe(false);
  expect(abaSvgCheck.hasSelectionHalo).toBe(false);

  // 6. Verify Cmd/Ctrl + Enter triggers export when no child dialog is open,
  //    does NOT fire when Settings modal is open, and Escape NEVER posts cancel!
  const idxBeforeShortcut = await getMessageCount(page);
  await frame.locator('.Ketcher-root').click({ position: { x: 120, y: 120 } });
  await page.keyboard.press('Control+Enter');
  const shortcutExport = await waitForMessage(page, 'svguest:ketcher:result', idxBeforeShortcut);
  expect(shortcutExport.msg.ket).toContain('"atoms"');

  // Press Escape on canvas -> must NOT emit svguest:ketcher:cancel
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const cancelsAfterEsc = await page.evaluate(() =>
    ((window as unknown as { __messages?: RecordedMessage[] }).__messages || []).filter(
      (m) => m.type === 'svguest:ketcher:cancel',
    ).length,
  );
  expect(cancelsAfterEsc).toBe(0);

  // Open Ketcher Settings child modal -> Ctrl+Enter must NOT emit svguest:ketcher:result
  await frame.getByTestId('settings-button').click();
  await expect(frame.locator('[class*="Dialog-module_dialog"], [role="dialog"]').first()).toBeVisible({
    timeout: 10_000,
  });
  const countDuringModal = await getMessageCount(page);
  await page.keyboard.press('Control+Enter');
  await page.waitForTimeout(300);
  const resultsDuringModal = await page.evaluate(
    (startIdx) =>
      ((window as unknown as { __messages?: RecordedMessage[] }).__messages || [])
        .slice(startIdx)
        .filter((m) => m.type === 'svguest:ketcher:result').length,
    countDuringModal,
  );
  expect(resultsDuringModal).toBe(0);
  // Close Settings modal via Escape (native Ketcher behavior)
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 7. Load Aspirin via load message -> export -> verify Miew 3D Viewer works
  const idxBeforeAspirin = await getMessageCount(page);
  await page.evaluate(
    ({ n, smiles }) => {
      const send = (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe;
      send({ type: 'svguest:ketcher:load', nonce: n, smiles, editMode: 'edit' });
      send({ type: 'svguest:ketcher:export', nonce: n });
    },
    { n: nonce, smiles: ASPIRIN_SMILES },
  );
  const aspirinResult = await waitForMessage(page, 'svguest:ketcher:result', idxBeforeAspirin);
  const savedAspirinKet = aspirinResult.msg.ket!;
  expect(savedAspirinKet).toContain('"atoms"');

  await frame.waitForFunction(() => typeof window.Miew === 'function', undefined, {
    timeout: 30_000,
  });
  const miewBtn = frame.locator('[data-testid="3D Viewer button"]').first();
  await expect(miewBtn).toBeVisible({ timeout: 15_000 });
  await miewBtn.click();
  await expect(frame.locator('[data-testid="miew-modal-button"]').first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(frame.locator('.miew-canvas canvas, .miew-container').first()).toBeVisible({
    timeout: 30_000,
  });
  await frame.locator('[data-testid="close-window-button"]').last().click();
  await page.waitForTimeout(250);

  // 8. Macromolecules mode Peptide FASTA & RNA HELM -> visible inter-monomer bonds + hidden fullscreen button
  await page.evaluate(
    ({ n, fasta }) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:load',
        nonce: n,
        fasta,
      }),
    { n: nonce, fasta: PEPTIDE_FASTA },
  );
  await frame.waitForFunction(
    async () => {
      const k = window.ketcher;
      if (!k || !window.isPolymerEditorTurnedOn) return false;
      try {
        const ket = await k.getKet();
        return ket.includes('"monomer"');
      } catch {
        return false;
      }
    },
    undefined,
    { timeout: 30_000 },
  );

  // Confirm Fullscreen button is also hidden in Macromolecules mode
  const macroFullscreenDisplay = await frame.evaluate(() => {
    const btn = document.querySelector('[data-testid="fullscreen-mode-button"]') as HTMLElement | null;
    return btn ? window.getComputedStyle(btn).display : 'missing';
  });
  expect(macroFullscreenDisplay).toBe('none');

  await frame.evaluate(() => window.ketcher?.setMode('flex'));
  await page.waitForTimeout(250);
  const idxBeforePeptide = await getMessageCount(page);
  await page.evaluate(
    (n) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:request-export',
        nonce: n,
        macroExportStyle: 'monomer',
      }),
    nonce,
  );
  const peptideResult = await waitForMessage(page, 'svguest:ketcher:result', idxBeforePeptide);
  expect(peptideResult.msg.isMacro).toBe(true);
  const peptideSvgAudit = await inspectExportedMacroSvg(page, peptideResult.msg.svg!);
  expect(peptideSvgAudit.visibleBonds).toBeGreaterThanOrEqual(4);
  expect(peptideSvgAudit.transparentHitAreas).toBe(0);
  expect(peptideSvgAudit.hasBlinking).toBe(false);
  expect(peptideSvgAudit.hasSelectionRect).toBe(false);
  expect(peptideSvgAudit.hasDynamicElement).toBe(false);

  // Load RNA HELM via load-query (Indigo path in Macromolecules mode)
  const idxBeforeRna = await getMessageCount(page);
  await page.evaluate(
    ({ n, helm }) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:load-query',
        nonce: n,
        query: helm,
      }),
    { n: nonce, helm: RNA_HELM },
  );
  await page.waitForFunction(
    (startIdx) => {
      const list = (window as unknown as { __messages?: RecordedMessage[] }).__messages || [];
      return list
        .slice(startIdx)
        .some((m) => m.type === 'svguest:ketcher:load-status' && m.status === 'loaded');
    },
    idxBeforeRna,
    { timeout: 30_000 },
  );
  await frame.evaluate(() => window.ketcher?.setMode('flex'));
  await page.waitForTimeout(200);

  const idxBeforeRnaExport = await getMessageCount(page);
  await page.evaluate(
    (n) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'request-export',
        nonce: n,
        macroExportStyle: 'monomer',
      }),
    nonce,
  );
  const macroResult = await waitForMessage(page, 'svguest:ketcher:result', idxBeforeRnaExport);
  expect(macroResult.msg.isMacro).toBe(true);
  const rnaSvgAudit = await inspectExportedMacroSvg(page, macroResult.msg.svg!);
  expect(rnaSvgAudit.visibleBonds).toBeGreaterThanOrEqual(8);
  expect(rnaSvgAudit.transparentHitAreas).toBe(0);
  const savedMacroKet = macroResult.msg.ket!;

  // Regression A: Macromolecules -> blank ket: "" switches cleanly back to Molecules mode
  await page.evaluate(
    (n) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:load',
        nonce: n,
        ket: '',
        editMode: 'new',
      }),
    nonce,
  );
  await frame.waitForFunction(() => window.isPolymerEditorTurnedOn === false, undefined, {
    timeout: 15_000,
  });

  // Regression B: Blank Molecules -> immediate load(savedMacroKet) + immediate request-export (zero delay)
  const idxBeforeRoundTrip = await getMessageCount(page);
  await page.evaluate(
    ({ n, ket }) => {
      const send = (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe;
      send({ type: 'svguest:ketcher:load', nonce: n, ket, editMode: 'edit' });
      send({ type: 'svguest:ketcher:request-export', nonce: n, macroExportStyle: 'monomer' });
    },
    { n: nonce, ket: savedMacroKet },
  );
  const roundTripResult = await waitForMessage(page, 'svguest:ketcher:result', idxBeforeRoundTrip);
  expect(roundTripResult.msg.isMacro).toBe(true);
  expect(roundTripResult.msg.ket).toContain('"monomer"');
  expect(roundTripResult.msg.ket).toContain('"U"');
  const roundTripSvgAudit = await inspectExportedMacroSvg(page, roundTripResult.msg.svg!);
  expect(roundTripSvgAudit.visibleBonds).toBeGreaterThanOrEqual(8);
  expect(roundTripSvgAudit.transparentHitAreas).toBe(0);

  // Regression C: Hot iframe in Macromolecules -> load Aspirin SMILES & KET switches back to Molecules
  const idxBeforeMicroReturn = await getMessageCount(page);
  await page.evaluate(
    ({ n, macroKet, microKet }) => {
      const send = (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe;
      send({ type: 'svguest:ketcher:load', nonce: n, smiles: 'CC(=O)Oc1ccccc1C(=O)O' });
      send({ type: 'svguest:ketcher:load', nonce: n, ket: macroKet });
      send({ type: 'svguest:ketcher:load', nonce: n, ket: microKet });
      send({ type: 'svguest:ketcher:request-export', nonce: n });
    },
    { n: nonce, macroKet: savedMacroKet, microKet: savedAspirinKet },
  );
  const microReturn = await waitForMessage(page, 'svguest:ketcher:result', idxBeforeMicroReturn);
  expect(await frame.evaluate(() => window.isPolymerEditorTurnedOn)).toBe(false);
  expect(microReturn.msg.isMacro).toBe(false);
  expect(microReturn.msg.ket).toContain('"atoms"');

  // Regression D: Stateless svguest:ketcher:render-batch (micro, reaction, stereo upgrade,
  // broken SMILES fallback, invalid error silence, and macro snapshot/restore leaving canvas untouched)
  await page.evaluate(
    (n) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:load-query',
        nonce: n,
        query: 'Caffeine',
      }),
    nonce,
  );
  await frame.waitForFunction(
    async () => {
      const k = window.ketcher;
      if (!k || window.isPolymerEditorTurnedOn) return false;
      try {
        const s = await k.getSmiles();
        return s.includes('N');
      } catch {
        return false;
      }
    },
    undefined,
    { timeout: 15_000 },
  );
  const canvasSmilesBeforeBatch = await frame.evaluate(() => window.ketcher!.getSmiles());

  const idxBeforeBatch = await getMessageCount(page);
  await page.evaluate(
    ({ n, fasta }) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:render-batch',
        nonce: n,
        reqId: 'batch-r5-1',
        items: [
          { key: 'sa', smiles: 'O=C(O)c1ccccc1O', query: 'Salicylic acid' },
          { key: 'rxn', smiles: 'CC(=O)O.OCC>>CC(=O)OCC.O' },
          { key: 'fallback', smiles: 'NOT_A_SMILES(((123', query: 'Aspirin' },
          {
            key: 'stereo',
            smiles: 'CC1=CC(=O)CC(C1(C=CC(=CC(=O)O)C)O)(C)C',
            query: 'ABA',
          },
          { key: 'invalid', smiles: 'INVALID_SMILES_$$$' },
          { key: 'macro', fasta, macroExportStyle: 'monomer' },
        ],
      }),
    { n: nonce, fasta: PEPTIDE_FASTA },
  );
  const batchReply = await waitForMessage(
    page,
    'svguest:ketcher:render-batch-result',
    idxBeforeBatch,
    60_000,
  );
  expect(batchReply.msg.reqId).toBe('batch-r5-1');
  const batchResults = batchReply.msg.results || [];
  expect(batchResults.length).toBe(6);

  const byKey = Object.fromEntries(batchResults.map((r) => [r.key, r]));
  expect(byKey.sa.ok).toBe(true);
  expect(byKey.sa.isMacro).toBe(false);
  const saAudit = await inspectCleanMoleculeSvg(page, byKey.sa.svg!);
  expect(saAudit.hasSvgRoot).toBe(true);
  expect(saAudit.hasWhiteBackdropRect).toBe(false);
  expect(saAudit.textElements).toBeGreaterThanOrEqual(2);

  expect(byKey.rxn.ok).toBe(true);
  expect(byKey.rxn.isMacro).toBe(false);
  const rxnAudit = await inspectCleanMoleculeSvg(page, byKey.rxn.svg!);
  expect(rxnAudit.hasSvgRoot).toBe(true);
  expect(rxnAudit.vectorElements).toBeGreaterThan(10);

  expect(byKey.fallback.ok).toBe(true);
  expect(byKey.fallback.source).toBe('builtin');
  expect(byKey.fallback.matchedName).toContain('Aspirin');

  expect(byKey.stereo.ok).toBe(true);
  expect(byKey.stereo.source).toBe('builtin');
  expect(byKey.stereo.smiles).toMatch(/[@/\\]/);

  expect(byKey.invalid.ok).toBe(false);
  expect(byKey.invalid.error).toBeTruthy();

  expect(byKey.macro.ok).toBe(true);
  expect(byKey.macro.isMacro).toBe(true);
  const macroBatchAudit = await inspectExportedMacroSvg(page, byKey.macro.svg!);
  expect(macroBatchAudit.visibleBonds).toBeGreaterThanOrEqual(4);

  // Confirm visible interactive canvas was restored back to Caffeine in Molecules mode
  expect(await frame.evaluate(() => Boolean(window.isPolymerEditorTurnedOn))).toBe(false);
  const canvasSmilesAfterBatch = await frame.evaluate(() => window.ketcher!.getSmiles());
  expect(canvasSmilesAfterBatch).toBe(canvasSmilesBeforeBatch);

  // Verify zero svguest:ketcher:error messages across the full flow
  const errorMsgs = await page.evaluate(() =>
    ((window as unknown as { __messages?: RecordedMessage[] }).__messages || []).filter(
      (m) => m.type === 'svguest:ketcher:error',
    ),
  );
  expect(errorMsgs).toEqual([]);
}

test.describe('svguest_ketcher Dual-Active & Dual-Mode E2E Verification', () => {
  test('Target 1a: Standalone site mode at root / (34px graphite bar, offline ABA + full lookup table, clean SVG download, About modal, no CNAME)', async ({
    page,
  }) => {
    expect(fs.existsSync(path.join(DIST_WEB_ROOT, 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(DIST_WEB_ROOT, 'manifest.json'))).toBe(true);
    expect(fs.existsSync(path.join(DIST_WEB_ROOT, 'CNAME'))).toBe(false);
    expect(fs.existsSync(path.join(DIST_WEB_COMPAT, 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(DIST_WEB_COMPAT, 'manifest.json'))).toBe(true);

    const headersText = fs.readFileSync(path.join(DIST_WEB_ROOT, '_headers'), 'utf8');
    expect(headersText).toContain('/manifest.json');
    expect(headersText).toContain('/svguest_ketcher.plugin.js');
    expect(headersText).toContain('/v3.21/manifest.json');
    expect(headersText).toContain('Access-Control-Allow-Origin: *');

    const { server, baseUrl } = await startStaticServer();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const externalRequests: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith(baseUrl) || url.startsWith('blob:') || url.startsWith('data:')) {
        void route.continue();
      } else {
        externalRequests.push(url);
        void route.abort('failed');
      }
    });

    try {
      await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean(window.ketcher), undefined, {
        timeout: 60_000,
      });

      // Verify exact 34px pure-text graphite bar styling and controls
      await expect(page.getByTestId('svk-shell')).toHaveAttribute('data-mode', 'standalone');
      const barMetrics = await page.evaluate(() => {
        const bar = document.querySelector('[data-testid="svk-standalone-bar"]') as HTMLElement;
        const input = document.querySelector('[data-testid="standalone-query-input"]') as HTMLInputElement;
        const loadBtn = document.querySelector('[data-testid="standalone-load-btn"]') as HTMLElement;
        const copyBtn = document.querySelector('[data-testid="standalone-copy-svg"]') as HTMLElement;
        const dlBtn = document.querySelector('[data-testid="standalone-download-svg"]') as HTMLElement;
        const svguestLink = document.querySelector('[data-testid="standalone-svguest-link"]') as HTMLAnchorElement;
        const aboutBtn = document.querySelector('[data-testid="standalone-about-btn"]') as HTMLElement;
        const barCs = window.getComputedStyle(bar);
        const inputCs = window.getComputedStyle(input);
        const btnCs = window.getComputedStyle(loadBtn);
        return {
          barHeight: Math.round(bar.getBoundingClientRect().height),
          barBg: barCs.backgroundColor,
          barBorderBottom: barCs.borderBottomColor,
          inputHeight: Math.round(input.getBoundingClientRect().height),
          inputFontSize: inputCs.fontSize,
          inputRadius: inputCs.borderRadius,
          inputPlaceholder: input.placeholder,
          btnHeight: Math.round(loadBtn.getBoundingClientRect().height),
          btnFontSize: btnCs.fontSize,
          btnRadius: btnCs.borderRadius,
          barText: bar.textContent || '',
          svguestHref: svguestLink.href,
          hasCopy: Boolean(copyBtn),
          hasDl: Boolean(dlBtn),
          hasAbout: Boolean(aboutBtn),
          hasBlueBtn: Array.from(bar.querySelectorAll('button, a')).some((el) => {
            const bg = window.getComputedStyle(el).backgroundColor;
            return bg.includes('59, 130, 246') || bg.includes('37, 99, 235');
          }),
        };
      });

      expect(barMetrics.barHeight).toBe(34);
      expect(barMetrics.barBg).toBe('rgb(31, 31, 31)');
      expect(barMetrics.barBorderBottom).toBe('rgb(46, 46, 46)');
      expect(barMetrics.inputHeight).toBe(24);
      expect(barMetrics.inputFontSize).toBe('12px');
      expect(barMetrics.inputRadius).toBe('4px');
      expect(barMetrics.inputPlaceholder).toBe('SMILES, name or CAS');
      expect(barMetrics.btnHeight).toBe(24);
      expect(barMetrics.btnFontSize).toBe('12px');
      expect(barMetrics.btnRadius).toBe('4px');
      expect(barMetrics.barText).toContain('Draw molecule');
      expect(barMetrics.barText).toContain('Load');
      expect(barMetrics.barText).toContain('Copy SVG');
      expect(barMetrics.barText).toContain('Download SVG');
      expect(barMetrics.barText).toContain('svguest');
      expect(barMetrics.barText).toContain('About');
      expect(barMetrics.barText).not.toContain('中文');
      expect(barMetrics.barText).not.toContain('ⓘ');
      expect(barMetrics.svguestHref).toBe('https://www.svguest.online/');
      expect(barMetrics.hasBlueBtn).toBe(false);

      // Load every required offline biochemical/plant physiology molecule via standalone input + Enter
      for (const name of REQUIRED_OFFLINE_MOLECULES) {
        await page.evaluate(() => window.ketcher?.setMolecule(''));
        const input = page.getByTestId('standalone-query-input');
        await input.fill(name);
        await input.press('Enter');
        await page.waitForFunction(
          async () => {
            const k = window.ketcher;
            if (!k) return false;
            const ket = await k.getKet();
            return ket.includes('"atoms"');
          },
          undefined,
          { timeout: 15_000 },
        );
      }

      // Load ABA (0ms offline), verify exact formula C15 H20 O4, and verify Download SVG strips white backdrop
      await page.evaluate(() => window.ketcher?.setMolecule(''));
      await page.getByTestId('standalone-query-input').fill('ABA');
      await page.getByTestId('standalone-query-input').press('Enter');
      await page.waitForFunction(
        async () => {
          const k = window.ketcher;
          if (!k) return false;
          const ket = await k.getKet();
          return ket.includes('"atoms"');
        },
        undefined,
        { timeout: 15_000 },
      );
      const abaCalc = await page.evaluate(async () => {
        const k = window.ketcher!;
        const ket = await k.getKet();
        return k.structService.calculate({ struct: ket, properties: ['gross'] });
      });
      expect(String(abaCalc.gross || '').replace(/\s+/g, '')).toBe('C15H20O4');

      const downloadPromise = page.waitForEvent('download');
      await page.getByTestId('standalone-download-svg').click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe('molecule.svg');
      const dlPath = await download.path();
      expect(dlPath).toBeTruthy();
      const downloadedSvg = fs.readFileSync(dlPath!, 'utf8');
      const svgCheck = await inspectCleanMoleculeSvg(page, downloadedSvg);
      expect(svgCheck.hasSvgRoot).toBe(true);
      expect(svgCheck.hasWhiteBackdropRect).toBe(false);
      expect(svgCheck.vectorElements).toBeGreaterThan(15);
      expect(svgCheck.textElements).toBeGreaterThanOrEqual(10);
      expect(svgCheck.textContents.some((t) => /^(?:chiral|abs)$/i.test(t))).toBe(false);
      expect(svgCheck.mainFontSize).not.toBeNull();
      expect(svgCheck.subFontSize).not.toBeNull();
      expect(svgCheck.subFontSize!).toBeLessThan(svgCheck.mainFontSize! * 0.85);
      expect(svgCheck.hasLegacyFontAttr).toBe(false);
      expect(svgCheck.hasDesc).toBe(false);
      expect(svgCheck.hasLayerSentinel).toBe(false);
      expect(svgCheck.hasSelectionHalo).toBe(false);

      // Open About modal and verify Apache-2.0, EPAM Ketcher/Indigo/Miew/Cairo credits & Releases link
      await page.getByTestId('standalone-about-btn').click();
      await expect(page.getByTestId('about-modal')).toBeVisible();
      await expect(page.getByTestId('about-version-line')).toContainText(EXPECTED_RELEASE_VERSION);
      await expect(page.getByTestId('about-modal')).toContainText('Apache-2.0');
      await expect(page.getByTestId('about-modal')).toContainText('Ketcher');
      await expect(page.getByTestId('about-modal')).toContainText('Indigo');
      await expect(page.getByTestId('about-modal')).toContainText('Miew');
      await expect(page.getByTestId('about-modal')).toContainText('Cairo');
      await expect(page.getByTestId('about-releases-link')).toHaveAttribute(
        'href',
        'https://github.com/JieqiangHe/svguest_ketcher/releases',
      );
      await page.getByTestId('about-tab-apache').click();
      await expect(page.getByTestId('about-modal-content')).toContainText('Apache License');
      await page.getByTestId('about-tab-third-party').click();
      await expect(page.getByTestId('about-modal-content')).toContainText('ketcher-core');
      await page.getByTestId('about-modal-close').click();
      await expect(page.getByTestId('about-modal')).toBeHidden();

      expect(externalRequests).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test('Target 1b: Embed headless mode served under GitHub Pages subpath /svguest_ketcher/ in sandboxed iframe', async ({
    page,
  }) => {
    const { server, baseUrl, requestLog } = await startStaticServer();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    try {
      const nonce = 'webembed1234abcd';
      const iframeSrc = `/svguest_ketcher/?embed=1&lang=en#nonce=${nonce}&theme=dark`;
      await page.goto(
        `${baseUrl}/harness-embed.html?src=${encodeURIComponent(iframeSrc)}`,
        { waitUntil: 'domcontentloaded' },
      );

      const frame = await getEditorFrame(page);
      await runEmbedModeVerification(page, frame, nonce, 'web', 'en');

      // Validate every entry in BUILTIN_MOLECULES parses and renders cleanly via render-batch
      const lookupSrc = fs.readFileSync(path.join(ROOT, 'src', 'moleculeLookup.ts'), 'utf8');
      const builtinItems: Array<{ key: string; query: string }> = [];
      for (const m of lookupSrc.matchAll(/canonicalName:\s*'([^']+)'[\s\S]*?aliases:\s*\['([^']+)'/g)) {
        builtinItems.push({ key: m[1], query: m[2] });
      }
      expect(builtinItems.length).toBeGreaterThanOrEqual(80);
      const idxBeforeBuiltins = await getMessageCount(page);
      await page.evaluate(
        ({ n, items }) =>
          (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
            type: 'svguest:ketcher:render-batch',
            nonce: n,
            reqId: 'batch-all-builtins',
            items,
          }),
        { n: nonce, items: builtinItems },
      );
      const allBuiltinsReply = await waitForMessage(
        page,
        'svguest:ketcher:render-batch-result',
        idxBeforeBuiltins,
        90_000,
      );
      const failedBuiltins = (allBuiltinsReply.msg.results || []).filter(
        (r) => !r.ok || !r.svg?.includes('<svg'),
      );
      expect(failedBuiltins).toEqual([]);

      // Prove strictly relative `./` loading under `/svguest_ketcher/` (never leaked to root `/assets/`)
      const badRootAssetRequests = requestLog.filter((p) => p.startsWith('/assets/'));
      expect(badRootAssetRequests).toEqual([]);

      const wasmLoadedUnderSubpath = requestLog.some(
        (p) => p.startsWith('/svguest_ketcher/assets/') && p.endsWith('.wasm'),
      );
      expect(wasmLoadedUnderSubpath).toBe(true);

      const miewChunkLoaded = requestLog.some(
        (p) =>
          p.startsWith('/svguest_ketcher/assets/') &&
          p.includes('miew-3d') &&
          p.endsWith('.js'),
      );
      expect(miewChunkLoaded).toBe(true);

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test('Target 2: dist-offline/svguest_ketcher.plugin.js unpacked into strict opaque sandbox="allow-scripts" blob: iframe completely offline', async ({
    page,
  }) => {
    expect(fs.existsSync(PLUGIN_FILE)).toBe(true);

    const pluginSource = fs.readFileSync(PLUGIN_FILE, 'utf8');
    expect(pluginSource.startsWith('/*!')).toBe(true);
    expect(pluginSource).toContain('Apache License');
    expect(pluginSource).toContain('EPAM Systems');
    expect(pluginSource).toContain('https://github.com/JieqiangHe/svguest_ketcher/releases');

    const { server, baseUrl } = await startStaticServer();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const blockedRequests: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    try {
      await page.goto(`${baseUrl}/harness-offline.html`, {
        waitUntil: 'domcontentloaded',
      });

      // Block ALL network traffic after harness + plugin script have loaded
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith('blob:') || url.startsWith('data:')) {
          void route.continue();
        } else {
          blockedRequests.push(url);
          void route.abort('internetdisconnected');
        }
      });

      const nonce = 'offline9876fedc';
      const unpackMeta = await page.evaluate(
        (hash) =>
          (
            window as unknown as {
              __unpackAndMountOffline: (h: string) => Promise<{
                version: string;
                gzBytes: number;
                htmlBytes: number;
                gzShaVerified: boolean;
                htmlShaVerified: boolean;
              }>;
            }
          ).__unpackAndMountOffline(hash),
        `#nonce=${nonce}&embed=1&theme=dark&lang=zh`,
      );

      expect(unpackMeta.version).toBe(EXPECTED_RELEASE_VERSION);
      expect(unpackMeta.gzShaVerified).toBe(true);
      expect(unpackMeta.htmlShaVerified).toBe(true);

      const frame = await getEditorFrame(page);

      // Verify strict opaque origin (sandbox="allow-scripts" without allow-same-origin)
      // and confirm #svk-storage-shim protects localStorage/sessionStorage & preserves ACS Arimo font
      await frame.waitForFunction(() => Boolean(window.ketcher), undefined, {
        timeout: 60_000,
      });
      const sandboxCheck = await frame.evaluate(() => {
        const origin = window.origin;
        window.localStorage.setItem('__svk_test__', 'ok');
        const lsVal = window.localStorage.getItem('__svk_test__');
        window.localStorage.removeItem('__svk_test__');
        window.sessionStorage.setItem('__svk_test__', 'ok2');
        const ssVal = window.sessionStorage.getItem('__svk_test__');
        window.sessionStorage.removeItem('__svk_test__');
        const acsSeeded = window.localStorage.getItem('ketcher-opts') || '';
        return { origin, lsVal, ssVal, hasAcsFont: acsSeeded.includes('Arimo') };
      });
      expect(sandboxCheck.origin).toBe('null');
      expect(sandboxCheck.lsVal).toBe('ok');
      expect(sandboxCheck.ssVal).toBe('ok2');
      expect(sandboxCheck.hasAcsFont).toBe(true);

      await runEmbedModeVerification(page, frame, nonce, 'offline-plugin', 'zh');

      expect(blockedRequests).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
