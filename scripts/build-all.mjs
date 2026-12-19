#!/usr/bin/env node
/**
 * Dual-Target Build Orchestrator (`npm run build`)
 *
 * 1. Ensures multi-language upstream Ketcher v3.21.0 (`en` + `zh-CN`) is built.
 * 2. Runs production runtime license audit gate & generates THIRD_PARTY_LICENSES.txt.
 * 3. Builds Target 1: `dist-web/v3.21/` (streaming `.wasm` + lazy Miew 3D + relative paths).
 * 4. Builds Target 2: `dist-offline/svguest_ketcher.plugin.js` (single-file offline HTML
 *    gzip level 9 compressed with plain-text Apache-2.0 / NOTICE / Sec. 4(b) header),
 *    and copies it to `dist-web/v3.21/svguest_ketcher.plugin.js`.
 * 5. Emits `manifest.json`, `dist-web/index.html`, and `dist-web/.nojekyll`.
 * 6. Logs raw and gzipped byte sizes of all artifacts.
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { ensureUpstreamKetcherI18n } from './build-ketcher-i18n.mjs';
import {
  auditProductionLicenses,
  GENERATED_THIRD_PARTY_PATH,
} from './audit-licenses.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const RELEASE_VERSION = process.env.SVGUEST_RELEASE_VERSION || '3.21.0-r2';
const KETCHER_VERSION = '3.21.0';
const INDIGO_VERSION = '1.49.0';
const SUBPATH_VERSION = 'v3.21';
const CORRESPONDING_SOURCE_URL =
  'https://github.com/JieqiangHe/svguest_ketcher/releases';

const DIST_WEB_ROOT = path.join(ROOT, 'dist-web');
const DIST_WEB_VER = path.join(DIST_WEB_ROOT, SUBPATH_VERSION);
const DIST_OFFLINE = path.join(ROOT, 'dist-offline');
const SINGLEFILE_DIR = path.join(DIST_OFFLINE, '_singlefile');

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function gzipSize(buf) {
  return zlib.gzipSync(buf, { level: 9 }).length;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function runVite(configFile) {
  const viteBin = path.join(ROOT, 'node_modules', '.bin', 'vite');
  console.log(`\n[build-all] Running Vite build (${configFile})...`);
  execFileSync(viteBin, ['build', '--config', configFile], {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

function sanitizeForJsBlockComment(text) {
  return text.replace(/\*\//g, '* /');
}

function verifyWebRelativePaths(webDir) {
  const indexHtmlPath = path.join(webDir, 'index.html');
  const html = fs.readFileSync(indexHtmlPath, 'utf8');

  // Must NOT contain root-relative `/assets/` references
  if (/(?:src|href)=["']\/assets\//i.test(html)) {
    throw new Error(
      '[build-all] Relative path invariant violated in dist-web/v3.21/index.html: found root-relative /assets/ URL!',
    );
  }

  // Must contain embedded OSS notices
  if (!html.includes('<script type="text/plain" id="ketcher-oss-notices"><<<SECTION:NOTICE>>>')) {
    throw new Error(
      '[build-all] Embedded #ketcher-oss-notices missing or unreplaced in dist-web/v3.21/index.html!',
    );
  }

  const assetsDir = path.join(webDir, 'assets');
  const assets = fs.readdirSync(assetsDir);
  const wasmFile = assets.find((f) => f.endsWith('.wasm'));
  if (!wasmFile) {
    throw new Error(
      '[build-all] Expected streaming .wasm binary in dist-web/v3.21/assets/!',
    );
  }

  const miewChunk = assets.find((f) => f.includes('miew-3d') && f.endsWith('.js'));
  if (!miewChunk) {
    throw new Error(
      '[build-all] Expected lazy-loaded miew-3d chunk in dist-web/v3.21/assets/!',
    );
  }

  // Verify no JS asset references root `/assets/`
  for (const file of assets) {
    if (!file.endsWith('.js') && !file.endsWith('.css')) continue;
    const content = fs.readFileSync(path.join(assetsDir, file), 'utf8');
    if (content.includes('"/assets/') || content.includes("'/assets/")) {
      throw new Error(
        `[build-all] Relative path invariant violated in assets/${file}: found root-relative "/assets/"!`,
      );
    }
  }

  console.log(
    `[build-all] Relative path & streaming checks passed (WASM: assets/${wasmFile}, lazy Miew: assets/${miewChunk}).`,
  );
}

function buildOfflinePluginPack() {
  const htmlPath = path.join(SINGLEFILE_DIR, 'index.html');
  if (!fs.existsSync(htmlPath)) {
    throw new Error(`[build-all] Single-file HTML not found at ${htmlPath}`);
  }

  const htmlStr = fs.readFileSync(htmlPath, 'utf8');
  if (
    /<script\b[^>]*\bsrc=/i.test(htmlStr) ||
    /<link\b[^>]*rel=["']stylesheet["'][^>]*href=/i.test(htmlStr)
  ) {
    throw new Error(
      '[build-all] Offline single-file HTML still contains external script or stylesheet references!',
    );
  }
  if (
    !htmlStr.includes(
      '<script type="text/plain" id="ketcher-oss-notices"><<<SECTION:NOTICE>>>',
    )
  ) {
    throw new Error(
      '[build-all] Offline single-file HTML missing embedded #ketcher-oss-notices!',
    );
  }

  const htmlBuf = Buffer.from(htmlStr, 'utf8');
  const gzBuf = zlib.gzipSync(htmlBuf, { level: 9 });
  const htmlSha256 = sha256(htmlBuf);
  const gzSha256 = sha256(gzBuf);
  const gzipBase64 = gzBuf.toString('base64');

  const apacheLicense = fs
    .readFileSync(path.join(ROOT, 'LICENSE'), 'utf8')
    .trim();
  const noticeText = fs.readFileSync(path.join(ROOT, 'NOTICE'), 'utf8').trim();

  const legalHeader = [
    '/*!',
    ' * ============================================================================',
    ` * svguest_ketcher Unified Offline Plugin Pack (${RELEASE_VERSION})`,
    ` * Bundled Engines: EPAM Ketcher ${KETCHER_VERSION} (en + zh-CN) | Indigo ${INDIGO_VERSION} WASM | Miew 0.11.1`,
    ' * License: Apache License, Version 2.0 (Apache-2.0)',
    ` * Corresponding Source Archives: ${CORRESPONDING_SOURCE_URL}`,
    ' * Full Third-Party Inventory: THIRD_PARTY_LICENSES.txt & embedded #ketcher-oss-notices',
    ' * ============================================================================',
    ' *',
    ' * --- NOTICE & APACHE-2.0 SECTION 4(b) MODIFICATION NOTICE ---',
    ...sanitizeForJsBlockComment(noticeText)
      .split('\n')
      .map((line) => (line ? ` * ${line}` : ' *')),
    ' *',
    ' * --- FULL APACHE LICENSE, VERSION 2.0 ---',
    ...sanitizeForJsBlockComment(apacheLicense)
      .split('\n')
      .map((line) => (line ? ` * ${line}` : ' *')),
    ' */',
  ].join('\n');

  const pluginSource =
    `${legalHeader}\n` +
    `(function (root) {\n` +
    `  'use strict';\n` +
    `  root.__SVGUEST_KETCHER_PLUGIN__ = {\n` +
    `    version: ${JSON.stringify(RELEASE_VERSION)},\n` +
    `    ketcherVersion: ${JSON.stringify(KETCHER_VERSION)},\n` +
    `    indigoVersion: ${JSON.stringify(INDIGO_VERSION)},\n` +
    `    htmlSha256: ${JSON.stringify(htmlSha256)},\n` +
    `    gzSha256: ${JSON.stringify(gzSha256)},\n` +
    `    gzBytes: ${gzBuf.length},\n` +
    `    htmlBytes: ${htmlBuf.length},\n` +
    `    gzipBase64: ${JSON.stringify(gzipBase64)}\n` +
    `  };\n` +
    `})(typeof window !== 'undefined' ? window : globalThis);\n`;

  fs.mkdirSync(DIST_OFFLINE, { recursive: true });
  const pluginPath = path.join(DIST_OFFLINE, 'svguest_ketcher.plugin.js');
  fs.writeFileSync(pluginPath, pluginSource, 'utf8');

  // Remove intermediate _singlefile directory
  fs.rmSync(SINGLEFILE_DIR, { recursive: true, force: true });

  return {
    pluginPath,
    pluginBytes: Buffer.byteLength(pluginSource, 'utf8'),
    pluginGzBytes: gzipSize(Buffer.from(pluginSource, 'utf8')),
    pluginSha256: sha256(Buffer.from(pluginSource, 'utf8')),
    htmlBytes: htmlBuf.length,
    htmlSha256,
    gzBytes: gzBuf.length,
    gzSha256,
  };
}

function collectFilesRecursive(dir, baseDir = dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full, baseDir));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).replace(/\\/g, '/');
      const buf = fs.readFileSync(full);
      results.push({
        path: rel,
        bytes: buf.length,
        gzipBytes: gzipSize(buf),
        sha256: sha256(buf),
      });
    }
  }
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

function writeRootLandingPage() {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>svguest_ketcher (${RELEASE_VERSION})</title>
    <meta http-equiv="refresh" content="0; url=./${SUBPATH_VERSION}/" />
    <style>
      body { font-family: Arimo, 'Liberation Sans', sans-serif; background: #1f1f1f; color: #ececec; margin: 0; padding: 32px; line-height: 1.6; }
      main { max-width: 720px; margin: 0 auto; background: #292929; border: 1px solid #3a3a3a; border-radius: 10px; padding: 24px 28px; }
      a { color: #60a5fa; }
      code { background: #171717; padding: 2px 6px; border-radius: 4px; }
    </style>
  </head>
  <body>
    <main>
      <h1>svguest_ketcher <code>${RELEASE_VERSION}</code></h1>
      <p>
        Independent Apache-2.0 sandboxed integration of EPAM Ketcher ${KETCHER_VERSION} &amp; Indigo ${INDIGO_VERSION}
        for <a href="https://www.svguest.online">svguest</a> (not affiliated with or endorsed by EPAM Systems, Inc.).
      </p>
      <ul>
        <li><a href="./${SUBPATH_VERSION}/">Launch Sandboxed Editor (<code>./${SUBPATH_VERSION}/</code>)</a></li>
        <li><a href="./${SUBPATH_VERSION}/svguest_ketcher.plugin.js">Unified Offline Plugin Pack (<code>svguest_ketcher.plugin.js</code>)</a></li>
        <li><a href="./${SUBPATH_VERSION}/manifest.json">Build Manifest (<code>manifest.json</code>)</a></li>
        <li><a href="./${SUBPATH_VERSION}/THIRD_PARTY_LICENSES.txt">Third-Party Production Licenses</a></li>
        <li><a href="${CORRESPONDING_SOURCE_URL}">Corresponding Source Archives (GitHub Releases)</a></li>
      </ul>
    </main>
  </body>
</html>
`;
  fs.writeFileSync(path.join(DIST_WEB_ROOT, 'index.html'), html, 'utf8');
  fs.writeFileSync(path.join(DIST_WEB_ROOT, '.nojekyll'), '', 'utf8');
}

function main() {
  const startedAt = Date.now();

  // Step 1: Ensure multi-language Ketcher v3.21.0 bundles exist
  ensureUpstreamKetcherI18n();

  // Step 2: Run production runtime license audit gate
  auditProductionLicenses();

  // Step 3: Build Target 1 (dist-web/v3.21/)
  runVite('vite.config.web.ts');
  verifyWebRelativePaths(DIST_WEB_VER);

  // Copy legal files into dist-web/v3.21/
  fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(DIST_WEB_VER, 'LICENSE'));
  fs.copyFileSync(path.join(ROOT, 'NOTICE'), path.join(DIST_WEB_VER, 'NOTICE'));
  fs.copyFileSync(
    GENERATED_THIRD_PARTY_PATH,
    path.join(DIST_WEB_VER, 'THIRD_PARTY_LICENSES.txt'),
  );

  // Step 4: Build Target 2 (dist-offline/svguest_ketcher.plugin.js)
  runVite('vite.config.offline.ts');
  const pluginMeta = buildOfflinePluginPack();

  // Copy legal files into dist-offline/ and copy unified plugin into dist-web/v3.21/
  fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(DIST_OFFLINE, 'LICENSE'));
  fs.copyFileSync(path.join(ROOT, 'NOTICE'), path.join(DIST_OFFLINE, 'NOTICE'));
  fs.copyFileSync(
    GENERATED_THIRD_PARTY_PATH,
    path.join(DIST_OFFLINE, 'THIRD_PARTY_LICENSES.txt'),
  );
  fs.copyFileSync(
    pluginMeta.pluginPath,
    path.join(DIST_WEB_VER, 'svguest_ketcher.plugin.js'),
  );

  // Step 5: Emit manifest.json for both dist-web/v3.21/ and dist-offline/
  const webFiles = collectFilesRecursive(DIST_WEB_VER);
  const manifest = {
    name: 'svguest_ketcher',
    version: RELEASE_VERSION,
    ketcherVersion: KETCHER_VERSION,
    indigoVersion: INDIGO_VERSION,
    miewVersion: '0.11.1',
    license: 'Apache-2.0',
    languages: ['en', 'zh-CN'],
    builtAt: new Date().toISOString(),
    correspondingSourceUrl: CORRESPONDING_SOURCE_URL,
    deployments: {
      primaryCdn: `https://www.svguest.online/ketcher/${SUBPATH_VERSION}/`,
      githubPagesMirror: `https://jieqianghe.github.io/svguest_ketcher/${SUBPATH_VERSION}/`,
    },
    offlinePlugin: {
      file: 'svguest_ketcher.plugin.js',
      bytes: pluginMeta.pluginBytes,
      gzipBytes: pluginMeta.pluginGzBytes,
      sha256: pluginMeta.pluginSha256,
      htmlBytes: pluginMeta.htmlBytes,
      htmlSha256: pluginMeta.htmlSha256,
      gzBytes: pluginMeta.gzBytes,
      gzSha256: pluginMeta.gzSha256,
    },
    files: webFiles,
  };

  const manifestJson = JSON.stringify(manifest, null, 2) + '\n';
  fs.writeFileSync(path.join(DIST_WEB_VER, 'manifest.json'), manifestJson, 'utf8');
  fs.writeFileSync(path.join(DIST_OFFLINE, 'manifest.json'), manifestJson, 'utf8');

  // Step 6: Write dist-web root redirect/info page & .nojekyll
  writeRootLandingPage();

  // Step 7: Report final raw and gzipped byte sizes of all artifacts
  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(`\n========================================================================`);
  console.log(`svguest_ketcher Dual-Target Build Complete (${elapsedSec}s)`);
  console.log(`========================================================================`);
  console.log(`Target 1 — dist-web/${SUBPATH_VERSION}/ (Streaming WASM + Lazy Miew):`);
  let totalWebRaw = 0;
  let totalWebGz = 0;
  for (const f of webFiles) {
    if (f.path === 'svguest_ketcher.plugin.js') continue;
    totalWebRaw += f.bytes;
    totalWebGz += f.gzipBytes;
    console.log(
      `  ${f.path.padEnd(48)} raw=${formatBytes(f.bytes).padStart(10)} (${f.bytes} B) | gzip=${formatBytes(f.gzipBytes).padStart(10)} (${f.gzipBytes} B)`,
    );
  }
  console.log(
    `  ${'TOTAL (excl. offline plugin copy)'.padEnd(48)} raw=${formatBytes(totalWebRaw).padStart(10)} (${totalWebRaw} B) | gzip=${formatBytes(totalWebGz).padStart(10)} (${totalWebGz} B)`,
  );

  console.log(`\nTarget 2 — dist-offline/svguest_ketcher.plugin.js (Unified Offline Pack):`);
  console.log(
    `  Single-file HTML (uncompressed)                  raw=${formatBytes(pluginMeta.htmlBytes).padStart(10)} (${pluginMeta.htmlBytes} B) | sha256=${pluginMeta.htmlSha256.slice(0, 16)}...`,
  );
  console.log(
    `  Single-file HTML (gzip level 9 payload)          gz =${formatBytes(pluginMeta.gzBytes).padStart(10)} (${pluginMeta.gzBytes} B) | sha256=${pluginMeta.gzSha256.slice(0, 16)}...`,
  );
  console.log(
    `  svguest_ketcher.plugin.js (UTF-8 JS + header)    raw=${formatBytes(pluginMeta.pluginBytes).padStart(10)} (${pluginMeta.pluginBytes} B) | gzip=${formatBytes(pluginMeta.pluginGzBytes).padStart(10)} (${pluginMeta.pluginGzBytes} B)`,
  );
  console.log(`========================================================================\n`);
}

main();
