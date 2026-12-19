#!/usr/bin/env node
/**
 * Automated Production Runtime License Audit & THIRD_PARTY_LICENSES.txt Generator
 *
 * - Walks the full production runtime dependency graph from package.json `dependencies`.
 * - Verifies exact license expressions (and inspects LICENSE/source files when package.json omits `license`).
 * - FAILS the build (exit code 1) if any runtime dependency is single-licensed under a
 *   GPLv3-incompatible license (AFL-3.0-only, Apache-1.0-only, MPL-1.0-only, proprietary, or unknown).
 * - For dual-licensed dependencies (e.g. `LGPL-2.1 OR MPL-1.1`), selects and records
 *   the GPLv3-compatible branch in THIRD_PARTY_LICENSES.txt.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export const GENERATED_THIRD_PARTY_PATH = path.join(
  ROOT,
  '.ketcher-upstream',
  'generated',
  'THIRD_PARTY_LICENSES.txt',
);

// Explicitly GPLv3-compatible SPDX identifiers allowed for bundled runtime dependencies
const GPLV3_COMPATIBLE_LICENSES = new Set([
  'MIT',
  'ISC',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'Unlicense',
  'CC0-1.0',
  'BlueOak-1.0.0',
  'WTFPL',
  'Zlib',
  'X11',
  'OFL-1.1',
  'Python-2.0',
  'PSF-2.0',
  'LGPL-2.1',
  'LGPL-2.1-only',
  'LGPL-2.1-or-later',
  'LGPL-3.0',
  'LGPL-3.0-only',
  'LGPL-3.0-or-later',
  'MPL-2.0',
  'GPL-3.0',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
]);

// Known GPLv3-incompatible licenses (fail if single-licensed)
const EXPLICIT_INCOMPATIBLE = new Set([
  'AFL-3.0',
  'Apache-1.0',
  'Apache-1.1',
  'MPL-1.0',
  'MPL-1.1',
  'CDDL-1.0',
  'CDDL-1.1',
  'CPL-1.0',
  'EPL-1.0',
  'EPL-2.0',
  'JSON',
  'UNLICENSED',
  'PROPRIETARY',
]);

function resolvePackageJson(pkgName, fromDir) {
  let dir = fromDir;
  while (true) {
    const candidate = path.join(dir, 'node_modules', pkgName, 'package.json');
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function readLicenseFileText(pkgDir) {
  const candidates = [
    'LICENSE',
    'LICENSE.md',
    'LICENSE.txt',
    'LICENSE.MIT',
    'LICENSE-MIT',
    'LICENCE',
    'LICENCE.md',
    'COPYING',
  ];
  for (const file of candidates) {
    const full = path.join(pkgDir, file);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return fs.readFileSync(full, 'utf8');
    }
  }
  return '';
}

function detectLicenseFromText(text) {
  if (!text) return null;
  if (/Apache License[\s\S]{0,80}Version 2\.0/i.test(text)) {
    return 'Apache-2.0';
  }
  if (/Permission is hereby granted, free of charge/i.test(text)) {
    return 'MIT';
  }
  if (/Permission to use, copy, modify, and\/or distribute this software/i.test(text)) {
    return 'ISC';
  }
  if (/Redistribution and use in source and binary forms/i.test(text)) {
    if (/Neither the name of|nor the names of its contributors/i.test(text)) {
      return 'BSD-3-Clause';
    }
    return 'BSD-2-Clause';
  }
  if (/Academic Free License/i.test(text)) {
    return 'AFL-3.0';
  }
  if (/Mozilla Public License Version 1\.0/i.test(text)) {
    return 'MPL-1.0';
  }
  if (/Mozilla Public License Version 1\.1/i.test(text)) {
    return 'MPL-1.1';
  }
  if (/Mozilla Public License Version 2\.0/i.test(text)) {
    return 'MPL-2.0';
  }
  if (/Apache Software License,\s*Version 1\.0/i.test(text)) {
    return 'Apache-1.0';
  }
  return null;
}

function extractRawLicenseExpression(pj, pkgDir) {
  let raw = '';
  if (typeof pj.license === 'string') {
    raw = pj.license.trim();
  } else if (pj.license && typeof pj.license === 'object' && pj.license.type) {
    raw = String(pj.license.type).trim();
  } else if (Array.isArray(pj.licenses) && pj.licenses.length > 0) {
    const types = pj.licenses
      .map((item) => (typeof item === 'string' ? item : item?.type))
      .filter(Boolean);
    raw = types.join(' OR ');
  }

  const licText = readLicenseFileText(pkgDir);

  if (!raw || raw.toUpperCase().startsWith('SEE LICENSE IN') || raw === 'BSD') {
    const detected = detectLicenseFromText(licText);
    if (detected) {
      return {
        rawLicense: raw || `${detected} (verified from LICENSE file)`,
        spdx: detected,
        licenseText: licText,
      };
    }
  }

  return {
    rawLicense: raw || 'UNKNOWN',
    spdx: raw || 'UNKNOWN',
    licenseText: licText,
  };
}

function stripOuterParens(expr) {
  let s = expr.trim();
  while (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0;
    let balanced = true;
    for (let i = 0; i < s.length - 1; i += 1) {
      if (s[i] === '(') depth += 1;
      else if (s[i] === ')') depth -= 1;
      if (depth === 0) {
        balanced = false;
        break;
      }
    }
    if (!balanced) break;
    s = s.slice(1, -1).trim();
  }
  return s;
}

function splitTopLevelOperator(expr, op) {
  const token = ` ${op} `;
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    else if (depth === 0 && expr.slice(i, i + token.length).toUpperCase() === token) {
      parts.push(expr.slice(start, i).trim());
      start = i + token.length;
      i += token.length - 1;
    }
  }
  parts.push(expr.slice(start).trim());
  return parts;
}

function isSimpleIdCompatible(id) {
  const clean = stripOuterParens(id).replace(/\s+WITH\s+.+$/i, '').trim();
  if (EXPLICIT_INCOMPATIBLE.has(clean)) return false;
  return GPLV3_COMPATIBLE_LICENSES.has(clean);
}

/**
 * Evaluates whether an SPDX expression has a GPLv3-compatible branch.
 * Returns `{ compatible: boolean, selectedBranch: string | null, isDual: boolean }`.
 */
export function evaluateSpdxGplv3Compatibility(expr) {
  const normalized = stripOuterParens(expr);
  if (!normalized || normalized === 'UNKNOWN') {
    return { compatible: false, selectedBranch: null, isDual: false };
  }

  const orBranches = splitTopLevelOperator(normalized, 'OR');
  const isDual = orBranches.length > 1;

  for (const branch of orBranches) {
    const cleanBranch = stripOuterParens(branch);
    const andTerms = splitTopLevelOperator(cleanBranch, 'AND');
    const allCompatible = andTerms.every((term) => {
      const inner = stripOuterParens(term);
      if (inner.includes(' OR ') || inner.includes(' or ')) {
        return evaluateSpdxGplv3Compatibility(inner).compatible;
      }
      return isSimpleIdCompatible(inner);
    });

    if (allCompatible) {
      return {
        compatible: true,
        selectedBranch: cleanBranch,
        isDual,
      };
    }
  }

  return { compatible: false, selectedBranch: null, isDual };
}

function extractCopyrightNotice(licenseText, pj) {
  if (licenseText) {
    const match = licenseText.match(/Copyright[^\n\r]{3,120}/i);
    if (match) return match[0].trim();
  }
  if (typeof pj.author === 'string') return pj.author;
  if (pj.author && typeof pj.author === 'object' && pj.author.name) {
    return pj.author.name;
  }
  return '';
}

function extractRepoUrl(pj) {
  if (typeof pj.repository === 'string') return pj.repository;
  if (pj.repository && typeof pj.repository === 'object' && pj.repository.url) {
    return pj.repository.url.replace(/^git\+/, '');
  }
  return pj.homepage || '';
}

export function auditProductionLicenses({ outputPath = GENERATED_THIRD_PARTY_PATH } = {}) {
  const rootPkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'),
  );

  // Verify exact version pinning in package.json (no ^ or ~ ranges)
  for (const section of ['dependencies', 'devDependencies']) {
    const deps = rootPkg[section] || {};
    for (const [name, ver] of Object.entries(deps)) {
      if (/^[~^*]|x/i.test(ver)) {
        throw new Error(
          `[license-audit] Non-exact version range detected in package.json ${section}: "${name}": "${ver}"`,
        );
      }
    }
  }

  const visitedDirs = new Set();
  const queue = Object.keys(rootPkg.dependencies || {}).map((name) => ({
    name,
    from: ROOT,
  }));

  const entries = [];
  const violations = [];
  const licenseCounts = new Map();

  while (queue.length > 0) {
    const { name, from } = queue.shift();
    const pjPath = resolvePackageJson(name, from);
    if (!pjPath) continue;

    const pkgDir = path.dirname(fs.realpathSync(pjPath));
    if (visitedDirs.has(pkgDir)) continue;
    visitedDirs.add(pkgDir);

    const pj = JSON.parse(fs.readFileSync(pjPath, 'utf8'));
    const { rawLicense, spdx, licenseText } = extractRawLicenseExpression(pj, pkgDir);
    const evaluation = evaluateSpdxGplv3Compatibility(spdx);

    const record = {
      name: pj.name,
      version: pj.version,
      rawLicense,
      spdx,
      selectedBranch: evaluation.selectedBranch,
      isDual: evaluation.isDual,
      copyright: extractCopyrightNotice(licenseText, pj),
      repository: extractRepoUrl(pj),
    };

    entries.push(record);
    const countKey = evaluation.selectedBranch || spdx;
    licenseCounts.set(countKey, (licenseCounts.get(countKey) || 0) + 1);

    if (!evaluation.compatible) {
      violations.push(record);
    }

    for (const dep of Object.keys(pj.dependencies || {})) {
      queue.push({ name: dep, from: pkgDir });
    }
    for (const dep of Object.keys(pj.optionalDependencies || {})) {
      queue.push({ name: dep, from: pkgDir });
    }
  }

  entries.sort((a, b) =>
    `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`),
  );

  if (violations.length > 0) {
    console.error('\n[license-audit] FAILED: GPLv3-incompatible runtime dependencies found:');
    for (const v of violations) {
      console.error(`  - ${v.name}@${v.version}: ${v.rawLicense} (SPDX: ${v.spdx})`);
    }
    process.exit(1);
  }

  const lines = [
    '===============================================================================',
    'svguest_ketcher — THIRD-PARTY PRODUCTION RUNTIME LICENSES',
    '===============================================================================',
    'Project: svguest_ketcher (Apache-2.0)',
    'Upstream Target: EPAM Ketcher 3.21.0 + Indigo 1.49.0 + Miew 0.11.1',
    'Corresponding Source: https://github.com/JieqiangHe/svguest_ketcher/releases',
    `Audited Production Packages: ${entries.length}`,
    'GPLv3 Compatibility Gate: PASSED (zero AFL-3.0-only, Apache-1.0-only, MPL-1.0-only, or proprietary runtime dependencies)',
    '',
    'License Summary (Selected GPLv3-Compatible Branches):',
  ];

  for (const [lic, count] of [...licenseCounts.entries()].sort()) {
    lines.push(`  - ${lic}: ${count}`);
  }

  lines.push(
    '',
    '-------------------------------------------------------------------------------',
    'COMPONENT INVENTORY',
    '-------------------------------------------------------------------------------',
  );

  for (const e of entries) {
    const branchNote = e.isDual
      ? ` [Dual-licensed: ${e.spdx} -> Selected GPLv3-compatible branch: ${e.selectedBranch}]`
      : '';
    lines.push(`${e.name}@${e.version} | License: ${e.rawLicense}${branchNote}`);
    if (e.copyright) lines.push(`  Copyright/Author: ${e.copyright}`);
    if (e.repository) lines.push(`  Source: ${e.repository}`);
  }

  lines.push(
    '',
    '-------------------------------------------------------------------------------',
    'NOTE ON FULL LICENSE TEXTS',
    '-------------------------------------------------------------------------------',
    'The full text of the Apache License, Version 2.0 is provided in LICENSE and in',
    'the embedded offline Licenses drawer. Upstream EPAM Ketcher attribution notices',
    'and Apache-2.0 Section 4(b) modification notices are provided in NOTICE.',
    'Exact pinned upstream sources for EPAM Ketcher v3.21.0 and EPAM Indigo 1.49.0',
    'are archived at https://github.com/JieqiangHe/svguest_ketcher/releases.',
    '',
  );

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const text = lines.join('\n');
  fs.writeFileSync(outputPath, text, 'utf8');

  console.log(
    `[license-audit] PASSED (${entries.length} runtime packages audited, 0 GPLv3-incompatible violations).`,
  );
  for (const [lic, count] of [...licenseCounts.entries()].sort()) {
    console.log(`  - ${lic}: ${count}`);
  }

  return { entries, licenseCounts, text, outputPath };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  auditProductionLicenses();
}
