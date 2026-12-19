import { test, expect, type Frame, type Page } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_WEB_VER = path.join(ROOT, 'dist-web', 'v3.21');
const DIST_OFFLINE = path.join(ROOT, 'dist-offline');

const EXPECTED_RELEASE_VERSION: string = (() => {
  if (process.env.SVGUEST_RELEASE_VERSION) {
    return process.env.SVGUEST_RELEASE_VERSION;
  }
  const manifestPath = path.join(DIST_WEB_VER, 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { version?: string };
    if (parsed.version) return parsed.version;
  }
  return '3.21.0-r2';
})();

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

const ASPIRIN_SMILES = 'CC(=O)Oc1ccccc1C(=O)O';
const RNA_HELM = 'RNA1{R(A)P.R(C)P.R(G)P.R(U)}$$$$';
const PEPTIDE_FASTA = '>Peptide1\nACDEF';

interface RecordedMessage {
  type: string;
  nonce?: string;
  version?: string;
  ketcherVersion?: string;
  indigoVersion?: string;
  mode?: string;
  svg?: string;
  ket?: string;
  smiles?: string;
  molfile?: string;
  isMacro?: boolean;
  message?: string;
}

function startSubpathServer(): Promise<{
  server: http.Server;
  baseUrl: string;
  requests: Array<{ url: string; status: number }>;
}> {
  const requests: Array<{ url: string; status: number }> = [];
  const prefix = '/subpath/v3.21/';

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = reqUrl.pathname;

    if (pathname === '/harness-web.html') {
      const html = `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Web Subpath Harness</title></head>
  <body style="margin:0;width:100vw;height:100vh;overflow:hidden;">
    <iframe id="editor-frame" style="width:100%;height:100%;border:0;"></iframe>
    <script>
      window.__messages = [];
      window.addEventListener('message', (e) => {
        if (e.data && typeof e.data === 'object' && typeof e.data.type === 'string' && e.data.type.startsWith('svguest:ketcher:')) {
          window.__messages.push(e.data);
        }
      });
      window.__mountWebIframe = (src) => {
        document.getElementById('editor-frame').src = src;
      };
      window.__sendToIframe = (msg) => {
        document.getElementById('editor-frame').contentWindow.postMessage(msg, '*');
      };
    </script>
  </body>
</html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    if (pathname === '/harness-offline.html') {
      const html = `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Offline Plugin Harness</title></head>
  <body style="margin:0;width:100vw;height:100vh;overflow:hidden;">
    <iframe id="editor-frame" style="width:100%;height:100%;border:0;"></iframe>
    <script src="/plugin/svguest_ketcher.plugin.js"></script>
    <script>
      window.__messages = [];
      window.addEventListener('message', (e) => {
        if (e.data && typeof e.data === 'object' && typeof e.data.type === 'string' && e.data.type.startsWith('svguest:ketcher:')) {
          window.__messages.push(e.data);
        }
      });
      window.__unpackAndMountOffline = async (hashFragment) => {
        const plugin = window.__SVGUEST_KETCHER_PLUGIN__;
        if (!plugin || !plugin.gzipBase64) throw new Error('Missing __SVGUEST_KETCHER_PLUGIN__');

        const bin = atob(plugin.gzipBase64);
        const gzBytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) gzBytes[i] = bin.charCodeAt(i);

        const toHex = (buf) => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
        const actualGzSha = toHex(await crypto.subtle.digest('SHA-256', gzBytes));
        if (actualGzSha !== plugin.gzSha256) {
          throw new Error('gzSha256 mismatch: ' + actualGzSha + ' vs ' + plugin.gzSha256);
        }

        const stream = new Response(gzBytes).body.pipeThrough(new DecompressionStream('gzip'));
        const htmlBuf = await new Response(stream).arrayBuffer();
        const actualHtmlSha = toHex(await crypto.subtle.digest('SHA-256', htmlBuf));
        if (actualHtmlSha !== plugin.htmlSha256) {
          throw new Error('htmlSha256 mismatch: ' + actualHtmlSha + ' vs ' + plugin.htmlSha256);
        }

        const blob = new Blob([htmlBuf], { type: 'text/html; charset=utf-8' });
        const blobUrl = URL.createObjectURL(blob);
        document.getElementById('editor-frame').src = blobUrl + hashFragment;
        return {
          version: plugin.version,
          gzBytes: plugin.gzBytes,
          htmlBytes: plugin.htmlBytes,
          gzShaVerified: true,
          htmlShaVerified: true,
        };
      };
      window.__sendToIframe = (msg) => {
        document.getElementById('editor-frame').contentWindow.postMessage(msg, '*');
      };
    </script>
  </body>
</html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    if (pathname === '/plugin/svguest_ketcher.plugin.js') {
      const pluginPath = path.join(DIST_OFFLINE, 'svguest_ketcher.plugin.js');
      const data = fs.readFileSync(pluginPath);
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(data);
      return;
    }

    // Enforce strict non-root subpath `/subpath/v3.21/` for dist-web!
    if (pathname.startsWith(prefix)) {
      let rel = pathname.slice(prefix.length);
      if (!rel || rel.endsWith('/')) rel += 'index.html';
      const safeRel = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
      const fullPath = path.join(DIST_WEB_VER, safeRel);
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        const ext = path.extname(fullPath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        });
        fs.createReadStream(fullPath).pipe(res);
        requests.push({ url: pathname, status: 200 });
        return;
      }
    }

    requests.push({ url: pathname, status: 404 });
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end(`Not Found: ${pathname}`);
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}`, requests });
    });
  });
}

async function waitForMessage(
  page: Page,
  type: string,
  afterIndex: number,
  timeout = 45_000,
): Promise<{ msg: RecordedMessage; index: number }> {
  const handle = await page.waitForFunction(
    ({ msgType, startIdx }) => {
      const list = (window as unknown as { __messages: RecordedMessage[] }).__messages;
      for (let i = startIdx; i < list.length; i += 1) {
        if (list[i].type === msgType) {
          return { msg: list[i], index: i };
        }
      }
      return null;
    },
    { msgType: type, startIdx: afterIndex },
    { timeout },
  );
  return (await handle.jsonValue()) as { msg: RecordedMessage; index: number };
}

async function getMessageCount(page: Page): Promise<number> {
  return page.evaluate(
    () => (window as unknown as { __messages: RecordedMessage[] }).__messages.length,
  );
}

async function getEditorFrame(page: Page): Promise<Frame> {
  const iframeHandle = await page.locator('#editor-frame').elementHandle();
  expect(iframeHandle).not.toBeNull();
  const frame = await iframeHandle!.contentFrame();
  expect(frame).not.toBeNull();
  return frame!;
}

async function runCoreSandboxVerification(
  page: Page,
  frame: Frame,
  nonce: string,
  expectedMode: 'web' | 'offline-plugin',
  initialLang: 'en' | 'zh',
) {
  // 1. Verify ready event
  const ready = await waitForMessage(page, 'svguest:ketcher:ready', 0, 60_000);
  expect(ready.msg.nonce).toBe(nonce);
  expect(ready.msg.version).toBe(EXPECTED_RELEASE_VERSION);
  expect(ready.msg.ketcherVersion).toBe('3.21.0');
  expect(ready.msg.indigoVersion).toContain('1.49');
  expect(ready.msg.mode).toBe(expectedMode);

  // 2. Verify initial language UI
  if (initialLang === 'zh') {
    await expect(frame.getByTestId('host-licenses-btn')).toContainText('开源许可');
    await expect(frame.getByTestId('host-submit-btn')).toContainText('插入画布');
  } else {
    await expect(frame.getByTestId('host-licenses-btn')).toContainText('Licenses');
    await expect(frame.getByTestId('host-submit-btn')).toContainText('Insert into Canvas');
  }

  // 3. Verify strict nonce rejection & empty-canvas export toast guard
  const countBeforeBadNonce = await getMessageCount(page);
  await page.evaluate(
    () =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:export',
        nonce: 'deadbeef-wrong-nonce',
      }),
  );
  await page.waitForTimeout(400);
  expect(await getMessageCount(page)).toBe(countBeforeBadNonce);

  // Empty canvas export should show toast and NOT emit result
  await page.evaluate(
    (n) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:export',
        nonce: n,
      }),
    nonce,
  );
  await expect(frame.getByTestId('svk-toast')).toBeVisible();
  expect(await getMessageCount(page)).toBe(countBeforeBadNonce);

  // 4. Small molecule load -> export valid Cairo SVG + KET + SMILES
  await page.evaluate(
    ({ n, smiles }) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:load',
        nonce: n,
        smiles,
        editMode: 'edit',
        lang: 'en',
      }),
    { n: nonce, smiles: ASPIRIN_SMILES },
  );

  await expect(frame.getByTestId('host-submit-btn')).toContainText('Update Structure');
  // Wait for Ketcher to load atoms onto the canvas
  await frame.waitForFunction(async () => {
    const k = window.ketcher;
    if (!k) return false;
    const ket = await k.getKet();
    return ket.includes('"atoms"') && ket.length > 200;
  });

  const idxBeforeMolExport = await getMessageCount(page);
  await page.evaluate(
    (n) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:export',
        nonce: n,
      }),
    nonce,
  );
  const molResult = await waitForMessage(
    page,
    'svguest:ketcher:result',
    idxBeforeMolExport,
  );
  expect(molResult.msg.nonce).toBe(nonce);
  expect(molResult.msg.isMacro).toBe(false);
  expect(molResult.msg.svg).toContain('<svg');
  expect(molResult.msg.svg).toContain('</svg>');
  expect(molResult.msg.ket).toContain('"atoms"');
  expect(molResult.msg.smiles && molResult.msg.smiles.length).toBeGreaterThan(5);
  expect(molResult.msg.molfile).toContain('M  END');

  // 5. Verify 3D Viewer (`window.Miew` + opening Miew dialog renders without console errors)
  await frame.waitForFunction(() => typeof window.Miew === 'function', undefined, {
    timeout: 30_000,
  });
  const miewBtn = frame.locator('[data-testid="3D Viewer button"]').first();
  await expect(miewBtn).toBeVisible();
  await miewBtn.click();
  await expect(frame.locator('[data-testid="miew-modal-button"]').first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(frame.locator('.miew-canvas canvas, .miew-container').first()).toBeVisible({
    timeout: 30_000,
  });
  // Close Miew modal cleanly
  await frame.locator('[data-testid="close-window-button"]').last().click();
  await page.waitForTimeout(300);

  // 6. Verify live en <-> zh Simplified Chinese switching (host bar + Ketcher native i18n)
  await frame.getByTestId('host-lang-toggle').click();
  await expect(frame.getByTestId('host-submit-btn')).toContainText('更新结构');
  await expect(frame.getByTestId('host-licenses-btn')).toContainText('开源许可');
  // Open Ketcher Settings dialog and verify native Chinese UI & 简体中文 option exist
  const settingsBtn = frame.locator('[data-testid="settings-button"]').first();
  await expect(settingsBtn).toBeVisible();
  await settingsBtn.click();
  await expect(frame.locator('button:has-text("常规编辑与显示")')).toBeVisible();
  await expect(frame.locator('text=简体中文').first()).toBeVisible();
  await expect(frame.locator('[data-testid="acs-style-button"]')).toContainText('ACS');
  await frame.locator('[data-testid="close-window-button"]').last().click();
  await page.waitForTimeout(250);

  // Switch back to English and verify restoration
  await frame.getByTestId('host-lang-toggle').click();
  await expect(frame.getByTestId('host-submit-btn')).toContainText('Update Structure');

  // 7. Verify offline `ⓘ Licenses` drawer displays Apache-2.0, NOTICE, Sec. 4(b), Third-Party, and Source URL
  await frame.getByTestId('host-licenses-btn').click();
  await expect(frame.getByTestId('license-drawer')).toBeVisible();
  await expect(frame.getByTestId('license-drawer-content')).toContainText(
    'APACHE LICENSE 2.0 SECTION 4(b) MODIFICATION NOTICE',
  );
  await expect(frame.getByTestId('license-drawer-content')).toContainText('EPAM Systems');
  await expect(frame.getByTestId('license-drawer')).toContainText(
    'https://github.com/JieqiangHe/svguest_ketcher/releases',
  );

  await frame.getByTestId('license-tab-apache').click();
  await expect(frame.getByTestId('license-drawer-content')).toContainText('Apache License');
  await expect(frame.getByTestId('license-drawer-content')).toContainText(
    'Version 2.0, January 2004',
  );

  await frame.getByTestId('license-tab-third-party').click();
  await expect(frame.getByTestId('license-drawer-content')).toContainText(
    'ketcher-react@3.21.0',
  );
  await expect(frame.getByTestId('license-drawer-content')).toContainText(
    'indigo-ketcher@1.49.0',
  );

  await frame.getByTestId('license-drawer-close').click();
  await expect(frame.getByTestId('license-drawer')).toBeHidden();

  // 8. Macromolecules mode RNA/Peptide load -> export without getSmiles() crash -> round-trip via load
  // Load peptide FASTA via RPC load (automatically switches to Macromolecules mode)
  await page.evaluate(
    ({ n, fasta }) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:load',
        nonce: n,
        fasta,
      }),
    { n: nonce, fasta: PEPTIDE_FASTA },
  );

  await expect(frame.getByTestId('macro-export-style-selector')).toBeVisible({
    timeout: 30_000,
  });
  await frame.waitForFunction(
    () => {
      const drawn = document.querySelector('#polymer-editor-canvas .drawn-structures');
      return Boolean(drawn && drawn.children.length > 0);
    },
    undefined,
    { timeout: 30_000 },
  );

  // Also test Quick Paste with RNA HELM inside Macromolecules mode
  await frame.getByTestId('quick-paste-input').fill(RNA_HELM);
  await frame.getByTestId('quick-paste-load').click();
  await frame.waitForFunction(
    async () => {
      const k = window.ketcher;
      if (!k) return false;
      const ket = await k.getKet();
      return ket.includes('"monomer"') && ket.includes('"R"') && ket.includes('"U"');
    },
    undefined,
    { timeout: 30_000 },
  );

  // Export Monomer / Ribbon SVG (must succeed without getSmiles() crash!)
  const idxBeforeMacroExport = await getMessageCount(page);
  await page.evaluate(
    (n) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:export',
        nonce: n,
        macroExportStyle: 'monomer',
      }),
    nonce,
  );
  const macroResult = await waitForMessage(
    page,
    'svguest:ketcher:result',
    idxBeforeMacroExport,
  );
  expect(macroResult.msg.nonce).toBe(nonce);
  expect(macroResult.msg.isMacro).toBe(true);
  expect(macroResult.msg.svg).toContain('<svg');
  expect(macroResult.msg.svg).toContain('viewBox=');
  expect(macroResult.msg.svg).not.toContain('rectangle-selection-area');
  expect(macroResult.msg.svg).not.toContain('dynamic-element');
  expect(macroResult.msg.ket).toContain('"monomer"');
  expect(typeof macroResult.msg.smiles).toBe('string');

  // Round-trip macromolecule KET via `svguest:ketcher:load` -> re-export
  const savedMacroKet = macroResult.msg.ket!;
  await page.evaluate(
    ({ n, ket }) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:load',
        nonce: n,
        ket,
      }),
    { n: nonce, ket: savedMacroKet },
  );
  await page.waitForTimeout(600);

  const idxBeforeRoundTrip = await getMessageCount(page);
  await page.evaluate(
    (n) =>
      (window as unknown as { __sendToIframe: (m: unknown) => void }).__sendToIframe({
        type: 'svguest:ketcher:export',
        nonce: n,
        macroExportStyle: 'monomer',
      }),
    nonce,
  );
  const roundTripResult = await waitForMessage(
    page,
    'svguest:ketcher:result',
    idxBeforeRoundTrip,
  );
  expect(roundTripResult.msg.isMacro).toBe(true);
  expect(roundTripResult.msg.ket).toContain('"monomer"');
  expect(roundTripResult.msg.svg).toContain('<svg');

  // 9. Verify Cancel message
  const idxBeforeCancel = await getMessageCount(page);
  await frame.getByTestId('host-cancel-btn').click();
  const cancelMsg = await waitForMessage(page, 'svguest:ketcher:cancel', idxBeforeCancel);
  expect(cancelMsg.msg.nonce).toBe(nonce);
}

test.describe('svguest_ketcher Dual-Target E2E Verification', () => {
  test('Target 1: dist-web/v3.21/ served under non-root /subpath/v3.21/', async ({
    page,
  }) => {
    const { server, baseUrl, requests } = await startSubpathServer();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    try {
      const nonce = 'a1b2c3d4e5f60718';
      await page.goto(`${baseUrl}/harness-web.html`);
      await page.evaluate(
        (src) =>
          (window as unknown as { __mountWebIframe: (s: string) => void }).__mountWebIframe(
            src,
          ),
        `${baseUrl}/subpath/v3.21/index.html#nonce=${nonce}&theme=dark&lang=en`,
      );

      const frame = await getEditorFrame(page);
      await runCoreSandboxVerification(page, frame, nonce, 'web', 'en');

      // Verify relative subpath invariant: ZERO 404s and streaming .wasm fetched under /subpath/v3.21/
      const notFounds = requests.filter((r) => r.status === 404);
      expect(notFounds).toEqual([]);
      const wasmFetched = requests.some(
        (r) => r.status === 200 && r.url.startsWith('/subpath/v3.21/') && r.url.endsWith('.wasm'),
      );
      expect(wasmFetched).toBe(true);

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test('Target 2: dist-offline/svguest_ketcher.plugin.js unpacked into blob: iframe completely offline', async ({
    page,
  }) => {
    // First validate the plain-text legal header on disk
    const pluginPath = path.join(DIST_OFFLINE, 'svguest_ketcher.plugin.js');
    const pluginHead = fs.readFileSync(pluginPath, 'utf8').slice(0, 24_000);
    expect(pluginHead.startsWith('/*!')).toBe(true);
    expect(pluginHead).toContain('Apache License');
    expect(pluginHead).toContain('Version 2.0, January 2004');
    expect(pluginHead).toContain('EPAM Systems');
    expect(pluginHead).toContain('SECTION 4(b) MODIFICATION NOTICE');
    expect(pluginHead).toContain('https://github.com/JieqiangHe/svguest_ketcher/releases');

    const { server, baseUrl } = await startSubpathServer();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const blockedRequests: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    try {
      await page.goto(`${baseUrl}/harness-offline.html`);

      // Go 100% network-offline before unpacking and mounting the blob: iframe!
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith('blob:') || url.startsWith('data:')) {
          return route.continue();
        }
        blockedRequests.push(url);
        return route.abort('internetdisconnected');
      });

      const nonce = 'f0e1d2c3b4a59687';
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
        `#nonce=${nonce}&theme=light&lang=zh`,
      );

      expect(unpackMeta.version).toBe(EXPECTED_RELEASE_VERSION);
      expect(unpackMeta.gzShaVerified).toBe(true);
      expect(unpackMeta.htmlShaVerified).toBe(true);

      const frame = await getEditorFrame(page);
      await runCoreSandboxVerification(page, frame, nonce, 'offline-plugin', 'zh');

      expect(blockedRequests).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
