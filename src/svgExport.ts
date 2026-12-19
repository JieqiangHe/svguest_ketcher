import { KetSerializer, provideEditorInstance, type Ketcher } from 'ketcher-core';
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

const LEAF_GRAPHIC_TAGS = new Set([
  'path',
  'line',
  'polyline',
  'polygon',
  'rect',
  'circle',
  'ellipse',
  'text',
  'tspan',
  'use',
]);

function isInvisiblePaint(value: string | null | undefined): boolean {
  if (!value) return true;
  const v = value.trim().toLowerCase();
  if (!v || v === 'none' || v === 'transparent') return true;
  const rgbaMatch = v.match(
    /^(?:rgba|hsla)\(\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*([0-9.]+)\s*\)$/,
  );
  if (rgbaMatch && parseFloat(rgbaMatch[1]) === 0) return true;
  return false;
}

function getInlineStyleProp(el: Element, prop: string): string {
  const styleAttr = el.getAttribute('style') || '';
  if (!styleAttr) return '';
  const re = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i');
  const m = styleAttr.match(re);
  return m ? m[1].trim() : '';
}

function getEffectiveSvgProp(el: Element, prop: string): string {
  const fromStyle = getInlineStyleProp(el, prop);
  if (fromStyle) return fromStyle;
  return (el.getAttribute(prop) || '').trim();
}

function parseStyleMap(styleAttr: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const decl of styleAttr.split(';')) {
    const idx = decl.indexOf(':');
    if (idx === -1) continue;
    const key = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (!key || !val || key === 'cursor' || key === 'pointer-events') continue;
    map.set(key, val);
  }
  return map;
}

function serializeStyleMap(map: Map<string, string>): string {
  return Array.from(map.entries())
    .map(([k, v]) => `${k}:${v}`)
    .join(';');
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
    const styleMap = parseStyleMap(dst.getAttribute('style') || '');
    const isBond = src.getAttribute('data-testid') === 'bond';
    const isLeaf = LEAF_GRAPHIC_TAGS.has(tag);

    if (isBond) {
      const stroke = cs.getPropertyValue('stroke').trim();
      const strokeWidth = cs.getPropertyValue('stroke-width').trim();
      const strokeDasharray = cs.getPropertyValue('stroke-dasharray').trim();
      const strokeLinecap = cs.getPropertyValue('stroke-linecap').trim();
      const strokeLinejoin = cs.getPropertyValue('stroke-linejoin').trim();
      const strokeOpacity = cs.getPropertyValue('stroke-opacity').trim();

      if (stroke && !isInvisiblePaint(stroke)) {
        styleMap.set('stroke', stroke);
      }
      if (strokeWidth) {
        styleMap.set('stroke-width', strokeWidth);
      }
      if (
        strokeDasharray &&
        strokeDasharray !== 'none' &&
        strokeDasharray !== '0' &&
        strokeDasharray !== '0px'
      ) {
        styleMap.set('stroke-dasharray', strokeDasharray);
      }
      if (strokeLinecap && strokeLinecap !== 'butt') {
        styleMap.set('stroke-linecap', strokeLinecap);
      }
      if (strokeLinejoin && strokeLinejoin !== 'miter') {
        styleMap.set('stroke-linejoin', strokeLinejoin);
      }
      if (strokeOpacity && strokeOpacity !== '1') {
        styleMap.set('stroke-opacity', strokeOpacity);
      }
      if (tag === 'path') {
        // Curved backbone/side-chain bonds must never fill closed curves
        styleMap.set('fill', 'none');
      }
    } else {
      for (const prop of INLINED_SVG_STYLE_PROPS) {
        const val = cs.getPropertyValue(prop).trim();
        if (!val) continue;
        if (prop === 'visibility' && val === 'visible') continue;
        if (prop === 'display' && val === 'inline') continue;
        if (prop === 'opacity' && val === '1') continue;
        if (prop === 'fill-opacity' && val === '1') continue;
        if (prop === 'stroke-opacity' && val === '1') continue;
        if (
          prop === 'stroke-dasharray' &&
          (val === 'none' || val === '0' || val === '0px')
        ) {
          continue;
        }
        if (prop === 'letter-spacing' && val === 'normal') continue;
        if (prop === 'font-style' && val === 'normal') continue;

        if (prop === 'font-family') {
          if (tag === 'text' || tag === 'tspan') {
            const normalized = val.includes('Arimo')
              ? val
              : `${OPEN_SOURCE_FONT_STACK}`;
            styleMap.set(prop, normalized);
          }
          continue;
        }

        // Skip pushing inherited black fill / none stroke onto container <g> or <line>
        if (prop === 'fill' && (!isLeaf || tag === 'line')) continue;
        if (prop === 'stroke' && !isLeaf) continue;

        if (
          prop === 'fill' ||
          prop === 'stroke' ||
          prop === 'stroke-width' ||
          prop === 'stroke-linecap' ||
          prop === 'stroke-linejoin' ||
          prop === 'font-size' ||
          prop === 'font-weight' ||
          prop === 'text-anchor' ||
          prop === 'dominant-baseline'
        ) {
          if (isLeaf && (!dst.hasAttribute(prop) || prop === 'stroke' || prop === 'stroke-width')) {
            styleMap.set(prop, val);
          }
        } else {
          styleMap.set(prop, val);
        }
      }
    }

    const merged = serializeStyleMap(styleMap);
    if (merged) {
      dst.setAttribute('style', merged);
    } else {
      dst.removeAttribute('style');
    }
  }
}

function isPureTransparentHitArea(el: Element): boolean {
  if (el.closest('defs, clipPath, mask, symbol')) return false;
  if (el.getAttribute('data-testid') === 'bond') return false;

  const tag = el.tagName.toLowerCase();
  const stroke = getEffectiveSvgProp(el, 'stroke');
  const strokeOpacity = getEffectiveSvgProp(el, 'stroke-opacity');
  const fill = getEffectiveSvgProp(el, 'fill');
  const fillOpacity = getEffectiveSvgProp(el, 'fill-opacity');

  const noVisibleStroke = isInvisiblePaint(stroke) || strokeOpacity === '0';
  const noVisibleFill = isInvisiblePaint(fill) || fillOpacity === '0';

  if (tag === 'line') {
    // SVG <line> renders only stroke; transparent/none stroke is purely an interactive hit target
    return noVisibleStroke;
  }
  if (tag === 'path' || tag === 'polyline') {
    return noVisibleStroke && noVisibleFill;
  }
  if (tag === 'circle') {
    // Strip hoverCircleAreaElement (r="1" fill="transparent" stroke-width="10")
    return noVisibleFill && noVisibleStroke;
  }
  return false;
}

function removeMacromoleculesUiChrome(svg: SVGSVGElement): void {
  // Note: Do NOT remove `.selection-area` — Ketcher's FlexModePolymerBondRenderer and
  // SnakeModePolymerBondRenderer assign `class="selection-area"` to visible bond lines/paths.
  const removeSelectors = [
    '#rectangle-selection-area',
    '.dynamic-element',
    '.blinking',
    '[data-testid*="selection"]:not([data-testid="bond"])',
    '[data-testid*="hover"]:not([data-testid="bond"])',
    '[data-testid*="attachment-point"]',
    '.monomer-selection',
    'use[href*="selection"]',
    'use[xlink\\:href*="selection"]',
    'use[href*="hover"]',
    'use[xlink\\:href*="hover"]',
  ];

  for (const selector of removeSelectors) {
    try {
      svg.querySelectorAll(selector).forEach((el) => el.remove());
    } catch {
      // Ignore selector syntax edge cases
    }
  }

  // Strip pure transparent interactive hit-test targets (e.g. stroke="transparent" stroke-width="10")
  svg.querySelectorAll('line, path, polyline, circle').forEach((el) => {
    if (isPureTransparentHitArea(el)) {
      el.remove();
    }
  });

  // Remove internal `selection-area` class name from retained visible bond elements
  svg.querySelectorAll('[data-testid="bond"]').forEach((el) => {
    el.classList.remove('selection-area');
    if (el.getAttribute('class') === '') {
      el.removeAttribute('class');
    }
  });

  svg.querySelectorAll('[pointer-events]').forEach((el) => {
    el.removeAttribute('pointer-events');
  });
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
      .replace(/\b(?:cursor|pointer-events)\s*:[^;]+;?/gi, '')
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

/**
 * Wrapper around `ketcher.getKet()` that works around an upstream Ketcher 3.21.0
 * bug where `getKet()` passes `this.editor.selection()` (`null`, not `undefined`)
 * into `KetSerializer.serialize()`, skipping `enableInitiallySelected()` on
 * hidden micromolecules carried into Macromolecules mode.
 */
export async function safeGetKet(ketcher: Ketcher): Promise<string> {
  try {
    return await ketcher.getKet();
  } catch (err) {
    if (window.isPolymerEditorTurnedOn) {
      const macroEditor = provideEditorInstance() as
        | {
            drawingEntitiesManager?: {
              micromoleculesHiddenEntities?: { clone: () => unknown };
            };
          }
        | undefined;
      const manager = macroEditor?.drawingEntitiesManager;
      const hidden = manager?.micromoleculesHiddenEntities;
      if (manager && hidden && typeof hidden.clone === 'function') {
        const ketSerializer = new KetSerializer();
        return (
          ketSerializer.serialize as (
            struct: unknown,
            drawingEntitiesManager?: unknown,
          ) => string
        )(hidden.clone(), manager);
      }
    }
    throw err;
  }
}

function isPureWhiteColor(raw: string): boolean {
  const v = raw.trim().toLowerCase().replace(/\s+/g, '');
  return (
    v === '#fff' ||
    v === '#ffffff' ||
    v === 'white' ||
    v === 'rgb(255,255,255)' ||
    v === 'rgba(255,255,255,1)' ||
    v === 'rgb(100%,100%,100%)' ||
    v === 'rgba(100%,100%,100%,1)'
  );
}

function parseSvgLength(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const s = raw.trim();
  if (s.endsWith('%')) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Strip pure-white full-canvas backdrop rectangles emitted by Cairo/Indigo SVG
 * renderers while preserving interior atom-label white masks and all vectors.
 */
export function stripSvgWhiteBackground(svgText: string): string {
  if (!svgText || !svgText.includes('<svg') || typeof DOMParser === 'undefined') {
    return svgText;
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, 'image/svg+xml');
    if (doc.querySelector('parsererror')) {
      return svgText;
    }
    const svgEl = doc.documentElement;
    if (!svgEl || svgEl.tagName.toLowerCase() !== 'svg') {
      return svgText;
    }

    // Strip pure white inline background style on root <svg> if present
    const rootStyle = svgEl.getAttribute('style') || '';
    if (rootStyle) {
      const cleanedRoot = rootStyle
        .replace(/\bbackground(?:-color)?\s*:\s*(?:#fff(?:fff)?|white|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\)|rgb\(\s*100%\s*,\s*100%\s*,\s*100%\s*\))\s*;?/gi, '')
        .trim();
      if (cleanedRoot) {
        svgEl.setAttribute('style', cleanedRoot);
      } else {
        svgEl.removeAttribute('style');
      }
    }

    // Determine canvas dimensions from viewBox or width/height
    let canvasW: number | null = null;
    let canvasH: number | null = null;
    const vb = (svgEl.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    if (vb.length === 4 && vb.every((n) => Number.isFinite(n)) && vb[2] > 0 && vb[3] > 0) {
      canvasW = vb[2];
      canvasH = vb[3];
    } else {
      canvasW = parseSvgLength(svgEl.getAttribute('width'));
      canvasH = parseSvgLength(svgEl.getAttribute('height'));
    }

    const rects = Array.from(svgEl.querySelectorAll('rect'));
    for (const rect of rects) {
      if (rect.closest('defs, clipPath, mask, pattern')) continue;

      const fill = getEffectiveSvgProp(rect, 'fill');
      if (!isPureWhiteColor(fill)) continue;

      const stroke = getEffectiveSvgProp(rect, 'stroke');
      if (stroke && !isInvisiblePaint(stroke)) continue;

      const wAttr = (rect.getAttribute('width') || '').trim();
      const hAttr = (rect.getAttribute('height') || '').trim();
      const isPercentFull = wAttr === '100%' && hAttr === '100%';

      let isCanvasSized = isPercentFull;
      if (!isCanvasSized && canvasW && canvasH) {
        const rw = parseSvgLength(wAttr);
        const rh = parseSvgLength(hAttr);
        if (rw !== null && rh !== null && rw >= canvasW * 0.95 && rh >= canvasH * 0.95) {
          isCanvasSized = true;
        }
      }

      if (isCanvasSized) {
        rect.remove();
      }
    }

    return new XMLSerializer().serializeToString(svgEl);
  } catch {
    return svgText;
  }
}

export async function exportStructureFromKetcher(
  ketcher: Ketcher,
  options: {
    isMacroMode: boolean;
    macroExportStyle: MacroExportStyle;
  },
): Promise<ExportResultPayload> {
  const ket = await safeGetKet(ketcher);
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
    svg = stripSvgWhiteBackground(await svgBlob.text());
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
