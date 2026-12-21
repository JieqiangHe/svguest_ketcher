import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import type { Plugin, UserConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = __dirname;

export const RELEASE_VERSION = process.env.SVGUEST_RELEASE_VERSION || '3.21.0-r4';
export const KETCHER_VERSION = '3.21.0';
export const INDIGO_VERSION = '1.49.0';

const UPSTREAM_I18N_DIR = path.join(ROOT_DIR, '.ketcher-upstream', `v${KETCHER_VERSION}`);
const GENERATED_THIRD_PARTY = path.join(
  ROOT_DIR,
  '.ketcher-upstream',
  'generated',
  'THIRD_PARTY_LICENSES.txt',
);

function buildEmbeddedNoticesPayload(): string {
  const notice = fs.existsSync(path.join(ROOT_DIR, 'NOTICE'))
    ? fs.readFileSync(path.join(ROOT_DIR, 'NOTICE'), 'utf8').trim()
    : '';
  const apacheLicense = fs.existsSync(path.join(ROOT_DIR, 'LICENSE'))
    ? fs.readFileSync(path.join(ROOT_DIR, 'LICENSE'), 'utf8').trim()
    : '';
  const thirdParty = fs.existsSync(GENERATED_THIRD_PARTY)
    ? fs.readFileSync(GENERATED_THIRD_PARTY, 'utf8').trim()
    : 'Run `npm run audit:licenses` to generate third-party licenses.';

  const combined = [
    '<<<SECTION:NOTICE>>>',
    notice,
    '<<<SECTION:APACHE_LICENSE>>>',
    apacheLicense,
    '<<<SECTION:THIRD_PARTY_LICENSES>>>',
    thirdParty,
  ].join('\n');

  // Escape any closing script tag sequence so inline `<script type="text/plain">` stays valid HTML
  return combined.replace(/<\/script/gi, '<\\/script');
}

export function injectOssNoticesPlugin(): Plugin {
  return {
    name: 'svguest-inject-oss-notices',
    transformIndexHtml(html) {
      return html.replace(
        '__SVGUEST_KETCHER_OSS_NOTICES__',
        () => buildEmbeddedNoticesPayload(),
      );
    },
  };
}

export function resolveKetcherMultiLanguageAliases(): Array<{
  find: string | RegExp;
  replacement: string;
}> {
  const reactI18nJs = path.join(UPSTREAM_I18N_DIR, 'ketcher-react', 'dist', 'index.js');
  const reactI18nCss = path.join(UPSTREAM_I18N_DIR, 'ketcher-react', 'dist', 'index.css');
  const macroI18nJs = path.join(
    UPSTREAM_I18N_DIR,
    'ketcher-macromolecules',
    'dist',
    'index.modern.js',
  );
  const macroI18nCss = path.join(
    UPSTREAM_I18N_DIR,
    'ketcher-macromolecules',
    'dist',
    'index.css',
  );

  const aliases: Array<{ find: string | RegExp; replacement: string }> = [];

  if (fs.existsSync(reactI18nJs) && fs.existsSync(macroI18nJs)) {
    aliases.push(
      { find: /^ketcher-react$/, replacement: reactI18nJs },
      { find: /^ketcher-react\/dist\/index\.css$/, replacement: reactI18nCss },
      { find: /^ketcher-macromolecules$/, replacement: macroI18nJs },
      {
        find: /^ketcher-macromolecules\/dist\/index\.css$/,
        replacement: macroI18nCss,
      },
    );
  }

  return aliases;
}

export function createBaseViteConfig(options: {
  modeName: 'web' | 'offline-plugin';
  structServiceEntry: string;
}): UserConfig {
  const nodeModules = path.join(ROOT_DIR, 'node_modules');

  return {
    root: ROOT_DIR,
    base: './',
    plugins: [react(), injectOssNoticesPlugin()],
    define: {
      global: 'globalThis',
      'process.env.NODE_ENV': JSON.stringify('production'),
      __SVGUEST_BUILD_MODE__: JSON.stringify(options.modeName),
      __SVGUEST_RELEASE_VERSION__: JSON.stringify(RELEASE_VERSION),
      __SVGUEST_KETCHER_VERSION__: JSON.stringify(KETCHER_VERSION),
      __SVGUEST_INDIGO_VERSION__: JSON.stringify(INDIGO_VERSION),
    },
    resolve: {
      dedupe: [
        'react',
        'react-dom',
        'i18next',
        'react-i18next',
        'ketcher-core',
        'ketcher-react',
        'ketcher-macromolecules',
        'miew',
        'miew-react',
        '@emotion/react',
        '@emotion/styled',
      ],
      alias: [
        {
          find: '__struct-service-provider__',
          replacement: path.resolve(ROOT_DIR, options.structServiceEntry),
        },
        {
          find: '__miew-react-original__',
          replacement: path.join(
            nodeModules,
            'miew-react',
            'dist',
            'index.modern.js',
          ),
        },
        {
          find: /^miew-react$/,
          replacement: path.resolve(ROOT_DIR, 'src/shims/miew-react-bridge.ts'),
        },
        ...resolveKetcherMultiLanguageAliases(),
        {
          find: /^events$/,
          replacement: path.join(nodeModules, 'events', 'events.js'),
        },
        {
          find: /^buffer$/,
          replacement: path.join(nodeModules, 'buffer', 'index.js'),
        },
        {
          find: /^process$/,
          replacement: path.join(nodeModules, 'process', 'browser.js'),
        },
      ],
    },
    esbuild: {
      legalComments: 'inline',
    },
    optimizeDeps: {
      include: ['events', 'buffer', 'process'],
    },
  };
}
