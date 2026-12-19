#!/usr/bin/env node
/**
 * Builds `ketcher-react@3.21.0` and `ketcher-macromolecules@3.21.0` from the
 * pinned upstream git tag `epam/ketcher@v3.21.0` with
 * `KETCHER_MULTI_LANGUAGE_BUILD=true` so Simplified Chinese (`zh-CN`) and
 * English (`en`) locale bundles are natively included in both packages.
 *
 * Output is cached under `.ketcher-upstream/v3.21.0/`.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export const KETCHER_TAG = 'v3.21.0';
export const KETCHER_REPO = 'https://github.com/epam/ketcher.git';
export const UPSTREAM_CACHE_DIR = path.join(ROOT, '.ketcher-upstream', KETCHER_TAG);

function run(cmd, args, cwd, env = process.env) {
  console.log(`[ketcher-i18n] $ ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, {
    cwd,
    env,
    stdio: 'inherit',
  });
}

function hasValidMultiLanguageCache() {
  const reactJs = path.join(UPSTREAM_CACHE_DIR, 'ketcher-react', 'dist', 'index.js');
  const reactCss = path.join(UPSTREAM_CACHE_DIR, 'ketcher-react', 'dist', 'index.css');
  const macroJs = path.join(
    UPSTREAM_CACHE_DIR,
    'ketcher-macromolecules',
    'dist',
    'index.modern.js',
  );
  const macroCss = path.join(
    UPSTREAM_CACHE_DIR,
    'ketcher-macromolecules',
    'dist',
    'index.css',
  );
  const metaPath = path.join(UPSTREAM_CACHE_DIR, 'build-meta.json');

  if (
    !fs.existsSync(reactJs) ||
    !fs.existsSync(reactCss) ||
    !fs.existsSync(macroJs) ||
    !fs.existsSync(macroCss) ||
    !fs.existsSync(metaPath)
  ) {
    return false;
  }

  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (meta.tag !== KETCHER_TAG || meta.multiLanguage !== true) {
      return false;
    }
    const reactContent = fs.readFileSync(reactJs, 'utf8');
    const macroContent = fs.readFileSync(macroJs, 'utf8');
    return (
      reactContent.includes('zh-CN') &&
      reactContent.includes('简体中文') &&
      macroContent.includes('zh-CN') &&
      /[\u4e00-\u9fff]/.test(macroContent)
    );
  } catch {
    return false;
  }
}

export function ensureUpstreamKetcherI18n({ force = false } = {}) {
  if (!force && hasValidMultiLanguageCache()) {
    console.log(
      `[ketcher-i18n] Cache hit: ${path.relative(ROOT, UPSTREAM_CACHE_DIR)} (zh-CN verified)`,
    );
    return UPSTREAM_CACHE_DIR;
  }

  const tmpSrcDir = path.join(ROOT, '.ketcher-upstream', `src-${KETCHER_TAG}`);
  fs.rmSync(tmpSrcDir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(tmpSrcDir), { recursive: true });

  console.log(
    `[ketcher-i18n] Cloning pinned ${KETCHER_REPO}@${KETCHER_TAG} for KETCHER_MULTI_LANGUAGE_BUILD=true...`,
  );
  run(
    'git',
    ['clone', '--depth', '1', '--branch', KETCHER_TAG, KETCHER_REPO, tmpSrcDir],
    ROOT,
  );

  const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: tmpSrcDir,
    encoding: 'utf8',
  }).trim();

  // Install only the 3 workspaces needed + root devDependencies (postcss, typescript, prettier)
  run(
    'npm',
    [
      'ci',
      '--ignore-scripts',
      '--include-workspace-root=true',
      '--workspace=packages/ketcher-core',
      '--workspace=packages/ketcher-react',
      '--workspace=packages/ketcher-macromolecules',
      '--no-audit',
      '--no-fund',
    ],
    tmpSrcDir,
  );

  const buildEnv = {
    ...process.env,
    NODE_ENV: 'production',
    KETCHER_MULTI_LANGUAGE_BUILD: 'true',
  };

  // Build ketcher-core (avoid `shx` from un-installed `example` workspace)
  const coreDir = path.join(tmpSrcDir, 'packages', 'ketcher-core');
  fs.rmSync(path.join(coreDir, 'dist'), { recursive: true, force: true });
  run('npm', ['run', 'ajv'], coreDir, buildEnv);
  run(
    path.join(tmpSrcDir, 'node_modules', '.bin', 'rollup'),
    ['-c', '-m', 'true'],
    coreDir,
    buildEnv,
  );
  run(
    path.join(tmpSrcDir, 'node_modules', '.bin', 'tsc-alias'),
    ['-p', 'tsconfig.json'],
    coreDir,
    buildEnv,
  );

  // Build ketcher-react and ketcher-macromolecules with multi-language enabled
  run('npm', ['run', 'build', '-w', 'ketcher-react'], tmpSrcDir, buildEnv);
  run('npm', ['run', 'build', '-w', 'ketcher-macromolecules'], tmpSrcDir, buildEnv);

  // Copy built dist outputs into stable cache directory
  fs.rmSync(UPSTREAM_CACHE_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(UPSTREAM_CACHE_DIR, 'ketcher-react'), { recursive: true });
  fs.mkdirSync(path.join(UPSTREAM_CACHE_DIR, 'ketcher-macromolecules'), {
    recursive: true,
  });

  fs.cpSync(
    path.join(tmpSrcDir, 'packages', 'ketcher-react', 'dist'),
    path.join(UPSTREAM_CACHE_DIR, 'ketcher-react', 'dist'),
    { recursive: true },
  );
  fs.copyFileSync(
    path.join(tmpSrcDir, 'packages', 'ketcher-react', 'package.json'),
    path.join(UPSTREAM_CACHE_DIR, 'ketcher-react', 'package.json'),
  );

  fs.cpSync(
    path.join(tmpSrcDir, 'packages', 'ketcher-macromolecules', 'dist'),
    path.join(UPSTREAM_CACHE_DIR, 'ketcher-macromolecules', 'dist'),
    { recursive: true },
  );
  fs.copyFileSync(
    path.join(tmpSrcDir, 'packages', 'ketcher-macromolecules', 'package.json'),
    path.join(UPSTREAM_CACHE_DIR, 'ketcher-macromolecules', 'package.json'),
  );

  fs.writeFileSync(
    path.join(UPSTREAM_CACHE_DIR, 'build-meta.json'),
    JSON.stringify(
      {
        tag: KETCHER_TAG,
        commit,
        multiLanguage: true,
        builtAt: new Date().toISOString(),
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );

  if (!hasValidMultiLanguageCache()) {
    throw new Error(
      '[ketcher-i18n] Multi-language verification failed: zh-CN strings were not emitted in built bundles!',
    );
  }

  // Remove temporary source checkout to keep cache compact
  fs.rmSync(tmpSrcDir, { recursive: true, force: true });
  console.log(
    `[ketcher-i18n] Built and verified en + zh-CN bundles in ${path.relative(ROOT, UPSTREAM_CACHE_DIR)}`,
  );
  return UPSTREAM_CACHE_DIR;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const force = process.argv.includes('--force');
  ensureUpstreamKetcherI18n({ force });
}
