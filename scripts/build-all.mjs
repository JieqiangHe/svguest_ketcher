#!/usr/bin/env node
/**
 * Dual-Target Build Orchestrator (`npm run build`)
 *
 * 1. Ensures multi-language upstream Ketcher v3.21.0 (`en` + `zh-CN`) is built.
 * 2. Runs production runtime license audit gate & generates THIRD_PARTY_LICENSES.txt.
 * 3. Builds Target 1 directly into `dist-web/` root (streaming `.wasm` + lazy Miew 3D
 *    + strict relative `./` paths for dual-active deployment at
 *    https://ketcher.svguest.online/ and https://jieqianghe.github.io/svguest_ketcher/).
 * 4. Builds Target 2: `dist-offline/svguest_ketcher.plugin.js` (single-file offline HTML
 *    gzip level 9 compressed with plain-text Apache-2.0 / NOTICE / Sec. 4(b) header),
 *    and copies it to `dist-web/svguest_ketcher.plugin.js`.
 * 5. Emits `manifest.json`, `.nojekyll`, `_headers` (CORS), `edgeone.json` (EdgeOne Pages
 *    CORS & Cache-Control rules), and a backward-compatible copy at `dist-web/v3.21/`
 *    (never emits a GitHub Pages `CNAME` file).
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

const RELEASE_VERSION = process.env.SVGUEST_RELEASE_VERSION || '3.21.0-r5';
const KETCHER_VERSION = '3.21.0';
const INDIGO_VERSION = '1.49.0';
const COMPAT_SUBPATH = 'v3.21';
const CORRESPONDING_SOURCE_URL =
  'https://github.com/JieqiangHe/svguest_ketcher/releases';

const DIST_WEB_ROOT = path.join(ROOT, 'dist-web');
const DIST_WEB_COMPAT = path.join(DIST_WEB_ROOT, COMPAT_SUBPATH);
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

function assertStorageShimBeforeModuleScript(html, label) {
  const shimIdx = html.indexOf('id="svk-storage-shim"');
  const moduleIdx = html.search(/<script\b[^>]*\btype=["']module["']/i);
  if (shimIdx === -1) {
    throw new Error(
      `[build-all] Opaque-sandbox Storage shim (#svk-storage-shim) missing in ${label}!`,
    );
  }
  if (moduleIdx === -1 || shimIdx >= moduleIdx) {
    throw new Error(
      `[build-all] #svk-storage-shim must appear strictly before <script type="module"> in ${label} (shimIdx=${shimIdx}, moduleIdx=${moduleIdx})!`,
    );
  }
}

function verifyWebRelativePaths(webDir, label) {
  const indexHtmlPath = path.join(webDir, 'index.html');
  const html = fs.readFileSync(indexHtmlPath, 'utf8');

  // Must NOT contain root-relative `/assets/`, `/svguest_ketcher/`, or `/v3.21/` URLs
  if (/(?:src|href)=["']\/(?:assets|svguest_ketcher|v3\.21)\//i.test(html)) {
    throw new Error(
      `[build-all] Relative path invariant violated in ${label}/index.html: found root-relative asset or subpath prefix!`,
    );
  }

  // Must reference relative `./assets/`
  if (!/(?:src|href)=["']\.\/assets\//i.test(html)) {
    throw new Error(
      `[build-all] Expected relative ./assets/ references in ${label}/index.html!`,
    );
  }

  // Must contain inline Storage shim strictly before the module bundle
  assertStorageShimBeforeModuleScript(html, `${label}/index.html`);

  // Must contain embedded OSS notices
  if (!html.includes('<script type="text/plain" id="ketcher-oss-notices"><<<SECTION:NOTICE>>>')) {
    throw new Error(
      `[build-all] Embedded #ketcher-oss-notices missing or unreplaced in ${label}/index.html!`,
    );
  }

  const assetsDir = path.join(webDir, 'assets');
  const assets = fs.readdirSync(assetsDir);
  const wasmFile = assets.find((f) => f.endsWith('.wasm'));
  if (!wasmFile) {
    throw new Error(
      `[build-all] Expected streaming .wasm binary in ${label}/assets/!`,
    );
  }

  const miewChunk = assets.find((f) => f.includes('miew-3d') && f.endsWith('.js'));
  if (!miewChunk) {
    throw new Error(
      `[build-all] Expected lazy-loaded miew-3d chunk in ${label}/assets/!`,
    );
  }

  // Verify no JS/CSS asset hard-codes root-relative `/assets/`, `/svguest_ketcher/`, or `/v3.21/`
  const forbiddenAssetPrefixRe = /["']\/(?:assets|svguest_ketcher|v3\.21)\//;
  for (const file of assets) {
    if (!file.endsWith('.js') && !file.endsWith('.css')) continue;
    const content = fs.readFileSync(path.join(assetsDir, file), 'utf8');
    if (forbiddenAssetPrefixRe.test(content)) {
      throw new Error(
        `[build-all] Relative path invariant violated in ${label}/assets/${file}: found hard-coded absolute path prefix!`,
      );
    }
  }

  console.log(
    `[build-all] Relative path, Storage shim ordering & streaming checks passed for ${label} (WASM: assets/${wasmFile}, lazy Miew: assets/${miewChunk}).`,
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
  assertStorageShimBeforeModuleScript(htmlStr, 'dist-offline/_singlefile/index.html');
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

function collectFilesRecursive(dir, baseDir = dir, ignoreNames = new Set()) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (dir === baseDir && ignoreNames.has(entry.name)) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full, baseDir, ignoreNames));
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

function copyDirRecursive(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, entry.name);
    const dst = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(src, dst);
    } else if (entry.isFile()) {
      fs.copyFileSync(src, dst);
    }
  }
}

function buildEdgeOneHeadersRules() {
  // EdgeOne Pages reads `edgeone.json` (Vercel-style `headers` rules; at most one `*`
  // wildcard per `source`). Catch-all rules are listed first and the resource-specific
  // rules after them, matching the ordering of the official EdgeOne example, so the
  // pinned `Cache-Control` values take precedence over the HTML revalidation default.
  const allowOrigin = { key: 'Access-Control-Allow-Origin', value: '*' };
  const cacheControl = (value) => ({ key: 'Cache-Control', value });
  const pinnedCacheRules = [
    ['manifest.json', 'public, max-age=300'],
    ['svguest_ketcher.plugin.js', 'public, max-age=3600'],
    ['assets/*', 'public, max-age=31536000, immutable'],
  ];
  const rules = [];
  for (const prefix of ['', `/${COMPAT_SUBPATH}`]) {
    rules.push({
      source: `${prefix}/*`,
      headers: [allowOrigin, cacheControl('public, max-age=0, must-revalidate')],
    });
    for (const [resource, value] of pinnedCacheRules) {
      rules.push({
        source: `${prefix}/${resource}`,
        headers: [allowOrigin, cacheControl(value)],
      });
    }
  }

  for (const rule of rules) {
    const wildcards = (rule.source.match(/\*/g) || []).length;
    if (!rule.source.startsWith('/') || rule.source.includes('//') || rule.source.endsWith('/')) {
      throw new Error(`[build-all] Invalid edgeone.json source: ${rule.source}`);
    }
    if (wildcards > 1) {
      throw new Error(`[build-all] edgeone.json source must contain at most one wildcard: ${rule.source}`);
    }
  }
  if (rules.length > 30) {
    throw new Error(`[build-all] edgeone.json exceeds the EdgeOne limit of 30 header rules (${rules.length}).`);
  }
  return rules;
}

function writeDualOriginHostFiles() {
  fs.writeFileSync(path.join(DIST_WEB_ROOT, '.nojekyll'), '', 'utf8');

  // Ensure no GitHub Pages CNAME file is emitted so github.io mirror stays active without 301 redirect
  const cnamePath = path.join(DIST_WEB_ROOT, 'CNAME');
  if (fs.existsSync(cnamePath)) {
    fs.rmSync(cnamePath, { force: true });
  }

  // Emit static-host CORS header rules (EdgeOne Pages / Cloudflare Pages / Netlify)
  // covering root `/` and legacy compatibility subpath `/v3.21/` (plus `/ketcher/v3.21/`).
  const headersContent = [
    '/manifest.json',
    '  Access-Control-Allow-Origin: *',
    '  Cache-Control: public, max-age=300',
    '',
    '/svguest_ketcher.plugin.js',
    '  Access-Control-Allow-Origin: *',
    '  Cache-Control: public, max-age=3600',
    '',
    '/assets/*',
    '  Access-Control-Allow-Origin: *',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    `/${COMPAT_SUBPATH}/manifest.json`,
    '  Access-Control-Allow-Origin: *',
    '  Cache-Control: public, max-age=300',
    '',
    `/${COMPAT_SUBPATH}/svguest_ketcher.plugin.js`,
    '  Access-Control-Allow-Origin: *',
    '  Cache-Control: public, max-age=3600',
    '',
    `/${COMPAT_SUBPATH}/assets/*`,
    '  Access-Control-Allow-Origin: *',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    `/ketcher/${COMPAT_SUBPATH}/manifest.json`,
    '  Access-Control-Allow-Origin: *',
    '  Cache-Control: public, max-age=300',
    '',
    `/ketcher/${COMPAT_SUBPATH}/svguest_ketcher.plugin.js`,
    '  Access-Control-Allow-Origin: *',
    '  Cache-Control: public, max-age=3600',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(DIST_WEB_ROOT, '_headers'), headersContent, 'utf8');

  // Emit the EdgeOne Pages rules file with the same CORS policy and cache tiers as
  // `_headers` (plus an HTML revalidation default). Only the root copy is emitted: EdgeOne
  // deploys the `dist-web/` root as-is from the orphan `release` branch.
  const edgeOneJson = `${JSON.stringify({ headers: buildEdgeOneHeadersRules() }, null, 2)}\n`;
  fs.writeFileSync(path.join(DIST_WEB_ROOT, 'edgeone.json'), edgeOneJson, 'utf8');
}

function mirrorToCompatSubpath() {
  fs.rmSync(DIST_WEB_COMPAT, { recursive: true, force: true });
  fs.mkdirSync(DIST_WEB_COMPAT, { recursive: true });

  const rootItemsToMirror = [
    'index.html',
    'assets',
    'LICENSE',
    'NOTICE',
    'THIRD_PARTY_LICENSES.txt',
    'svguest_ketcher.plugin.js',
    'manifest.json',
  ];

  for (const name of rootItemsToMirror) {
    const src = path.join(DIST_WEB_ROOT, name);
    const dst = path.join(DIST_WEB_COMPAT, name);
    if (!fs.existsSync(src)) continue;
    const stat = fs.statSync(src);
    if (stat.isDirectory()) {
      copyDirRecursive(src, dst);
    } else {
      fs.copyFileSync(src, dst);
    }
  }
}

function main() {
  const startedAt = Date.now();

  // Step 1: Ensure multi-language Ketcher v3.21.0 bundles exist
  ensureUpstreamKetcherI18n();

  // Step 2: Run production runtime license audit gate
  auditProductionLicenses();

  // Step 3: Build Target 1 directly into `dist-web/` root
  runVite('vite.config.web.ts');
  verifyWebRelativePaths(DIST_WEB_ROOT, 'dist-web');

  // Copy legal files into dist-web/ root
  fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(DIST_WEB_ROOT, 'LICENSE'));
  fs.copyFileSync(path.join(ROOT, 'NOTICE'), path.join(DIST_WEB_ROOT, 'NOTICE'));
  fs.copyFileSync(
    GENERATED_THIRD_PARTY_PATH,
    path.join(DIST_WEB_ROOT, 'THIRD_PARTY_LICENSES.txt'),
  );

  // Step 4: Build Target 2 (dist-offline/svguest_ketcher.plugin.js)
  runVite('vite.config.offline.ts');
  const pluginMeta = buildOfflinePluginPack();

  // Copy legal files into dist-offline/ and copy unified plugin into dist-web/ root
  fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(DIST_OFFLINE, 'LICENSE'));
  fs.copyFileSync(path.join(ROOT, 'NOTICE'), path.join(DIST_OFFLINE, 'NOTICE'));
  fs.copyFileSync(
    GENERATED_THIRD_PARTY_PATH,
    path.join(DIST_OFFLINE, 'THIRD_PARTY_LICENSES.txt'),
  );
  fs.copyFileSync(
    pluginMeta.pluginPath,
    path.join(DIST_WEB_ROOT, 'svguest_ketcher.plugin.js'),
  );

  // Step 5: Emit manifest.json for both dist-web/ root and dist-offline/
  const webFiles = collectFilesRecursive(
    DIST_WEB_ROOT,
    DIST_WEB_ROOT,
    new Set([COMPAT_SUBPATH, '.nojekyll', '_headers', 'edgeone.json', 'manifest.json', 'CNAME']),
  );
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
      primary: 'https://ketcher.svguest.online/',
      githubPagesMirror: 'https://jieqianghe.github.io/svguest_ketcher/',
      subdomainMirror: 'https://ketcher.svguest.online/',
      primaryCdn: 'https://ketcher.svguest.online/',
      legacySubpath: `https://ketcher.svguest.online/${COMPAT_SUBPATH}/`,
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
  fs.writeFileSync(path.join(DIST_WEB_ROOT, 'manifest.json'), manifestJson, 'utf8');
  fs.writeFileSync(path.join(DIST_OFFLINE, 'manifest.json'), manifestJson, 'utf8');

  // Step 6: Mirror a backward-compatible copy at dist-web/v3.21/ and emit .nojekyll + _headers + edgeone.json
  mirrorToCompatSubpath();
  verifyWebRelativePaths(DIST_WEB_COMPAT, `dist-web/${COMPAT_SUBPATH}`);
  writeDualOriginHostFiles();

  // Step 7: Report final raw and gzipped byte sizes of all artifacts
  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(`\n========================================================================`);
  console.log(`svguest_ketcher Dual-Target Build Complete (${elapsedSec}s)`);
  console.log(`========================================================================`);
  console.log(`Target 1 - dist-web/ root (+ ${COMPAT_SUBPATH}/ compat copy, Streaming WASM + Lazy Miew):`);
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

  console.log(`\nTarget 2 - dist-offline/svguest_ketcher.plugin.js (Unified Offline Pack):`);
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
