import { provideEditorInstance, type Ketcher } from 'ketcher-core';
import { OPEN_SOURCE_FONT_STACK } from './acsDefaults';
import type { MacroExportStyle } from './types';

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

export class EmptyCanvasError extends Error {
  constructor() {
    super('Canvas is empty');
    this.name = 'EmptyCanvasError';
  }
}

interface KetDocument {
  root?: {
    nodes?: Array<Record<string, unknown>>;
    templates?: Array<Record<string, unknown>>;
    connections?: Array<Record<string, unknown>>;
  };
  [key: string]: unknown;
}

export function parseKetSafe(ket: string): KetDocument | null {
  if (!ket || !ket.trim()) return null;
  try {
    const parsed = JSON.parse(ket) as unknown;
    if (parsed && typeof parsed === 'object') {
      return parsed as KetDocument;
    }
    return null;
  } catch {
    return null;
  }
}

export function isKetEmpty(ket: string): boolean {
  const doc = parseKetSafe(ket);
  if (!doc || !doc.root) return true;
  const nodes = doc.root.nodes;
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return true;
  }

  for (const node of nodes) {
    const ref = typeof node.$ref === 'string' ? node.$ref : undefined;
    if (!ref) {
      // Inline node (e.g., monomer, rnaPreset, text, simpleObject, arrow)
      if (node.type && node.type !== 'molecule') return false;
      const atoms = node.atoms;
      if (Array.isArray(atoms) && atoms.length > 0) return false;
      continue;
    }

    const target = doc[ref] as Record<string, unknown> | undefined;
    if (!target) continue;
    const type = typeof target.type === 'string' ? target.type : '';
    if (type === 'molecule') {
      const atoms = target.atoms;
      if (Array.isArray(atoms) && atoms.length > 0) return false;
    } else {
      // Any non-molecule entity (monomer, rnaPreset, text, rxnArrow, etc.)
      return false;
    }
  }

  return true;
}

export function ketContainsMacromolecules(ket: string): boolean {
  const doc = parseKetSafe(ket);
  if (!doc) return false;

  if (Array.isArray(doc.root?.templates) && doc.root.templates.length > 0) {
    return true;
  }

  for (const [key, value] of Object.entries(doc)) {
    if (key === 'root' || key === 'header' || !value || typeof value !== 'object') {
      continue;
    }
    const type = (value as Record<string, unknown>).type;
    if (
      type === 'monomer' ||
      type === 'ambiguousMonomer' ||
      type === 'monomerTemplate' ||
      type === 'ambiguousMonomerTemplate' ||
      type === 'rnaPreset'
    ) {
      return true;
    }
  }

  return false;
}

const INLINED_SVG_STYLE_PROPS = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'letter-spacing',
  'visibility',
  'display',
] as const;

function collectReferencedIds(root: Element): Set<string> {
  const ids = new Set<string>();
  const urlRe = /url\(#([^)\s'"]+)\)/g;

  const inspectElement = (el: Element) => {
    const href =
      el.getAttribute('href') || el.getAttributeNS(XLINK_NS, 'href') || '';
    if (href.startsWith('#') && href.length > 1) {
      ids.add(href.slice(1));
    }
    for (const attr of Array.from(el.attributes)) {
      let match: RegExpExecArray | null;
      urlRe.lastIndex = 0;
      while ((match = urlRe.exec(attr.value)) !== null) {
        ids.add(match[1]);
      }
    }
  };

  inspectElement(root);
  root.querySelectorAll('*').forEach(inspectElement);
  return ids;
}

function inlineComputedStyles(sourceRoot: Element, cloneRoot: Element): void {
  const srcNodes = [sourceRoot, ...Array.from(sourceRoot.querySelectorAll('*'))];
  const dstNodes = [cloneRoot, ...Array.from(cloneRoot.querySelectorAll('*'))];
  const count = Math.min(srcNodes.length, dstNodes.length);

  for (let i = 0; i < count; i += 1) {
    const src = srcNodes[i];
    const dst = dstNodes[i];
    const tag = src.tagName.toLowerCase();
    if (tag === 'defs' || tag === 'symbol' || tag === 'clippath' || tag === 'mask') {
      continue;
    }

    const cs = window.getComputedStyle(src);
    const styleParts: string[] = [];

    for (const prop of INLINED_SVG_STYLE_PROPS) {
      const val = cs.getPropertyValue(prop).trim();
      if (!val) continue;
      if (prop === 'visibility' && val === 'visible') continue;
      if (prop === 'display' && val === 'inline') continue;
      if (prop === 'opacity' && val === '1') continue;
      if (prop === 'fill-opacity' && val === '1') continue;
      if (prop === 'stroke-opacity' && val === '1') continue;
      if (prop === 'stroke-dasharray' && val === 'none') continue;
      if (prop === 'letter-spacing' && val === 'normal') continue;
      if (prop === 'font-style' && val === 'normal') continue;

      if (prop === 'font-family') {
        const normalized = val.includes('Arimo')
          ? val
          : `${OPEN_SOURCE_FONT_STACK}`;
        styleParts.push(`${prop}:${normalized}`);
        continue;
      }

      if (
        (prop === 'fill' ||
          prop === 'stroke' ||
          prop === 'stroke-width' ||
          prop === 'stroke-linecap' ||
          prop === 'stroke-linejoin' ||
          prop === 'font-size' ||
          prop === 'font-weight' ||
          prop === 'text-anchor' ||
          prop === 'dominant-baseline') &&
        !dst.hasAttribute(prop)
      ) {
        styleParts.push(`${prop}:${val}`);
      } else if (
        prop === 'fill-opacity' ||
        prop === 'stroke-opacity' ||
        prop === 'stroke-dasharray' ||
        prop === 'opacity' ||
        prop === 'visibility' ||
        prop === 'display'
      ) {
        styleParts.push(`${prop}:${val}`);
      }
    }

    if (styleParts.length > 0) {
      const prevStyle = (dst.getAttribute('style') || '')
        .replace(/\bcursor\s*:[^;]+;?/gi, '')
        .trim();
      const merged = prevStyle
        ? `${prevStyle.replace(/;$/, '')};${styleParts.join(';')}`
        : styleParts.join(';');
      dst.setAttribute('style', merged);
    }
  }
}

function removeMacromoleculesUiChrome(svg: SVGSVGElement): void {
  const removeSelectors = [
    '#rectangle-selection-area',
    '.dynamic-element',
    '[data-testid*="selection"]',
    '[data-testid*="hover"]',
    '[data-testid*="attachment-point"]',
    '.selection-area',
    '.monomer-selection',
    'use[href*="selection"]',
    'use[xlink\\:href*="selection"]',
  ];

  for (const selector of removeSelectors) {
    try {
      svg.querySelectorAll(selector).forEach((el) => el.remove());
    } catch {
      // Ignore selector syntax edge cases
    }
  }

  svg.querySelectorAll('text').forEach((el) => {
    el.removeAttribute('cursor');
  });
  svg.querySelectorAll('rect').forEach((el) => {
    if (el.getAttribute('cursor') === 'text') {
      el.removeAttribute('cursor');
    }
  });
  svg.querySelectorAll('[style]').forEach((el) => {
    const cleaned = (el.getAttribute('style') || '')
      .replace(/\bcursor\s*:[^;]+;?/gi, '')
      .trim();
    if (cleaned) {
      el.setAttribute('style', cleaned);
    } else {
      el.removeAttribute('style');
    }
  });
}

function computeTightViewBox(
  liveCanvas: SVGSVGElement,
  liveDrawnStructures: Element,
  margin: number,
): { x: number; y: number; width: number; height: number } | null {
  const drawnRect = liveDrawnStructures.getBoundingClientRect();
  if (!drawnRect || drawnRect.width <= 0 || drawnRect.height <= 0) {
    return null;
  }

  const ctm = liveCanvas.getScreenCTM();
  if (ctm) {
    try {
      const inv = ctm.inverse();
      const pt1 = liveCanvas.createSVGPoint();
      pt1.x = drawnRect.left;
      pt1.y = drawnRect.top;
      const p1 = pt1.matrixTransform(inv);

      const pt2 = liveCanvas.createSVGPoint();
      pt2.x = drawnRect.right;
      pt2.y = drawnRect.bottom;
      const p2 = pt2.matrixTransform(inv);

      const minX = Math.min(p1.x, p2.x) - margin;
      const minY = Math.min(p1.y, p2.y) - margin;
      const width = Math.abs(p2.x - p1.x) + margin * 2;
      const height = Math.abs(p2.y - p1.y) + margin * 2;

      if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
        return { x: minX, y: minY, width, height };
      }
    } catch {
      // Fallback to client rect difference below
    }
  }

  const canvasRect = liveCanvas.getBoundingClientRect();
  return {
    x: drawnRect.x - canvasRect.x - margin,
    y: drawnRect.y - canvasRect.y - margin,
    width: drawnRect.width + margin * 2,
    height: drawnRect.height + margin * 2,
  };
}

/**
 * Cleanly serialize the active Macromolecules SVG viewport (Monomer / Ribbon view):
 * - Inlines computed monomer/bond/text presentation styles
 * - Preserves and inlines referenced `<defs>` / `<symbol>` definitions
 * - Strips selection handles, hover overlays, and pointer cursor styles
 * - Crops `viewBox` tightly around `.drawn-structures`
 */
export function serializeMacromoleculesViewportSvg(margin = 12): string | null {
  const macroEditor = provideEditorInstance() as
    | { canvas?: SVGSVGElement }
    | undefined;

  const liveCanvas: SVGSVGElement | null =
    macroEditor?.canvas ||
    (document.querySelector('#polymer-editor-canvas') as SVGSVGElement | null) ||
    (document.querySelector('svg .drawn-structures')?.closest('svg') as SVGSVGElement | null);

  if (!liveCanvas) return null;

  const liveDrawnStructures = liveCanvas.querySelector('.drawn-structures');
  if (!liveDrawnStructures || liveDrawnStructures.children.length === 0) {
    return null;
  }

  const bbox = computeTightViewBox(liveCanvas, liveDrawnStructures, margin);
  if (!bbox) return null;

  const exportSvg = document.createElementNS(SVG_NS, 'svg');
  exportSvg.setAttribute('xmlns', SVG_NS);
  exportSvg.setAttribute('xmlns:xlink', XLINK_NS);
  exportSvg.setAttribute('width', bbox.width.toFixed(2));
  exportSvg.setAttribute('height', bbox.height.toFixed(2));
  exportSvg.setAttribute(
    'viewBox',
    `${bbox.x.toFixed(2)} ${bbox.y.toFixed(2)} ${bbox.width.toFixed(2)} ${bbox.height.toFixed(2)}`,
  );

  // Clone canvas defs first
  const exportDefs = document.createElementNS(SVG_NS, 'defs');
  const existingDefIds = new Set<string>();

  liveCanvas.querySelectorAll('defs').forEach((defsEl) => {
    Array.from(defsEl.children).forEach((child) => {
      const clonedDef = child.cloneNode(true) as Element;
      const id = clonedDef.getAttribute('id');
      if (id) {
        if (existingDefIds.has(id)) return;
        existingDefIds.add(id);
      }
      exportDefs.appendChild(clonedDef);
    });
  });

  // Clone drawn structures and inline computed styles from live DOM
  const clonedDrawn = liveDrawnStructures.cloneNode(true) as Element;
  inlineComputedStyles(liveDrawnStructures, clonedDrawn);
  exportSvg.appendChild(clonedDrawn);

  // Strip UI selection overlays and handles
  removeMacromoleculesUiChrome(exportSvg);

  // Inline any external <defs> / <symbol> referenced by <use href="#..."> or url(#...)
  const neededIds = collectReferencedIds(clonedDrawn);
  const visitedIds = new Set<string>();
  const queue = Array.from(neededIds);

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visitedIds.has(id)) continue;
    visitedIds.add(id);
    if (existingDefIds.has(id)) continue;

    const target = document.getElementById(id);
    if (!target) continue;

    const clonedTarget = target.cloneNode(true) as Element;
    existingDefIds.add(id);
    exportDefs.appendChild(clonedTarget);

    for (const nestedId of collectReferencedIds(clonedTarget)) {
      if (!visitedIds.has(nestedId)) {
        queue.push(nestedId);
      }
    }
  }

  if (exportDefs.children.length > 0) {
    exportSvg.insertBefore(exportDefs, exportSvg.firstChild);
  }

  const serialized = new XMLSerializer().serializeToString(exportSvg);
  if (!serialized || !serialized.includes('<svg')) {
    return null;
  }
  return serialized;
}

export interface ExportResultPayload {
  svg: string;
  ket: string;
  smiles: string;
  molfile: string;
  isMacro: boolean;
}

async function safeCallString(
  fn: () => Promise<string> | string,
  timeoutMs = 8000,
): Promise<string> {
  try {
    const value = await Promise.race([
      Promise.resolve().then(fn),
      new Promise<string>((resolve) => {
        window.setTimeout(() => resolve(''), timeoutMs);
      }),
    ]);
    return typeof value === 'string' ? value : '';
  } catch {
    return '';
  }
}

export async function exportStructureFromKetcher(
  ketcher: Ketcher,
  options: {
    isMacroMode: boolean;
    macroExportStyle: MacroExportStyle;
  },
): Promise<ExportResultPayload> {
  const ket = await ketcher.getKet();
  if (isKetEmpty(ket)) {
    throw new EmptyCanvasError();
  }

  const isMacro = options.isMacroMode || ketContainsMacromolecules(ket);

  // `getSmiles()` throws synchronously in Macromolecules mode; guard both sync throws and rejections.
  const smiles = await safeCallString(() => ketcher.getSmiles(), isMacro ? 2000 : 15000);
  const molfile = await safeCallString(() => ketcher.getMolfile(), isMacro ? 5000 : 15000);

  let svg: string | null = null;

  if (isMacro && options.macroExportStyle === 'monomer') {
    svg = serializeMacromoleculesViewportSvg(12);
  }

  if (!svg) {
    const svgBlob = await ketcher.generateImage(ket, {
      outputFormat: 'svg',
    });
    svg = await svgBlob.text();
  }

  if (!svg || !svg.includes('<svg')) {
    throw new Error('SVG rendering returned empty output');
  }

  return {
    svg,
    ket,
    smiles,
    molfile,
    isMacro,
  };
}
