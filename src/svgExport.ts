import {
  KetSerializer,
  Render,
  normalizeSettingsForForm,
  provideEditorInstance,
  type Ketcher,
  type RenderOptions,
  type Struct,
} from 'ketcher-core';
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

export async function safeCallString(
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

const CANONICAL_BOND_UNITS = 40;

const UNIT_TO_PX: Record<string, number> = {
  px: 1,
  pt: 4 / 3,
  cm: 37.795278,
  inch: 96,
};

const OPEN_STRAIGHT_SEGMENTS_RE =
  /^(?:\s*M\s*-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?[\s,]+-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*L\s*-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?[\s,]+-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*)+$/i;

const MOLECULE_PRESENTATION_PROPS = new Set<string>([
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'letter-spacing',
  'text-decoration',
]);

interface MicroRenderLike {
  paper?: { canvas?: SVGSVGElement };
  ctab?: { molecule?: Struct };
  options?: Record<string, unknown>;
  userOptions?: Record<string, unknown>;
}

interface MicroEditorLike {
  render?: MicroRenderLike;
  struct?: () => Struct | null;
  options?: () => Record<string, unknown>;
}

function toPxExact(value: unknown, unit: unknown, fallbackPx: number): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  if (!Number.isFinite(n) || n <= 0) return fallbackPx;
  const u = typeof unit === 'string' ? unit.trim().toLowerCase() : 'px';
  const factor = UNIT_TO_PX[u] ?? 1;
  return n * factor;
}

function formatSvgNum(n: number): string {
  const rounded = Math.round(n * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function extractFontFamilyName(rawFont: unknown): string {
  if (typeof rawFont !== 'string') return OPEN_SOURCE_FONT_STACK;
  const stripped = rawFont
    .trim()
    .replace(/^(?:(?:italic|oblique|normal|bold|bolder|lighter|\d{3})\s+)*/i, '')
    .replace(/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)(?:\/\d+(?:\.\d+)?(?:px|pt|em|rem|%)?)?\s+/i, '')
    .trim();
  return stripped || OPEN_SOURCE_FONT_STACK;
}

function isHiddenOrSentinelNode(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  if (tag === 'desc' || tag === 'title') return true;

  const cls = (el.getAttribute('class') || '').trim();
  if (tag === 'rect' && /\b[a-z]+Layer\b/i.test(cls)) {
    return true;
  }

  const display = getEffectiveSvgProp(el, 'display').toLowerCase();
  if (display === 'none') return true;

  const visibility = getEffectiveSvgProp(el, 'visibility').toLowerCase();
  if (visibility === 'hidden') return true;

  const opStr = getEffectiveSvgProp(el, 'opacity');
  if (opStr) {
    const op = parseFloat(opStr);
    if (Number.isFinite(op) && op <= 0) return true;
  }

  if (tag === 'text') {
    const txt = (el.textContent || '').replace(/[\u200b\ufeff]/g, '');
    if (!txt.trim()) return true;
  }

  return false;
}

function normalizeMoleculeSvgElement(el: Element, defaultFontFamily: string): void {
  const tag = el.tagName.toLowerCase();

  // Promote CSS inline presentation properties onto clean SVG attributes
  const styleAttr = el.getAttribute('style') || '';
  if (styleAttr) {
    for (const decl of styleAttr.split(';')) {
      const idx = decl.indexOf(':');
      if (idx === -1) continue;
      const prop = decl.slice(0, idx).trim().toLowerCase();
      const val = decl
        .slice(idx + 1)
        .trim()
        .replace(/\s*!important$/i, '');
      if (!val || !MOLECULE_PRESENTATION_PROPS.has(prop)) continue;
      el.setAttribute(prop, val);
    }
    el.removeAttribute('style');
  }

  // Strip Raphael shorthand `font` attribute (carries bogus "30px ..." size) and UI attrs
  el.removeAttribute('font');
  el.removeAttribute('cursor');
  el.removeAttribute('pointer-events');
  el.removeAttribute('class');
  el.removeAttribute('data-testid');
  el.removeAttribute('data-text-id');
  el.removeAttribute('data-label-text');

  // Normalize numeric lengths by stripping trailing "px"
  for (const attr of ['stroke-width', 'font-size', 'letter-spacing']) {
    const val = el.getAttribute(attr);
    if (val && /^-?(?:\d+\.?\d*|\.\d+)px$/i.test(val.trim())) {
      el.setAttribute(attr, val.trim().slice(0, -2));
    }
  }

  if (tag === 'text' || tag === 'tspan') {
    const ff = el.getAttribute('font-family');
    if (ff) {
      el.setAttribute('font-family', extractFontFamilyName(ff));
    } else if (tag === 'text') {
      el.setAttribute('font-family', defaultFontFamily);
    }
    if (tag === 'text' && !el.hasAttribute('stroke')) {
      el.setAttribute('stroke', 'none');
    }
    // Strip redundant font-size="normal" / font-weight="normal"
    if (el.getAttribute('font-weight') === 'normal') el.removeAttribute('font-weight');
    if (el.getAttribute('font-style') === 'normal') el.removeAttribute('font-style');
  }

  // Open 2-point bond line paths emitted by Raphael often set fill="#000" alongside stroke="#000".
  // Setting fill="none" keeps geometry identical while exposing Fill: None in vector editors.
  if (tag === 'path') {
    const d = el.getAttribute('d') || '';
    const stroke = el.getAttribute('stroke') || '';
    if (
      stroke &&
      !isInvisiblePaint(stroke) &&
      !/[Zz]/.test(d) &&
      OPEN_STRAIGHT_SEGMENTS_RE.test(d)
    ) {
      el.setAttribute('fill', 'none');
    }
  }
}

/**
 * WYSIWYG vector export for Small Molecules & Reactions rendered via an isolated
 * off-screen Ketcher Raphael `Render` instance:
 * - Preserves Ketcher's exact directional `H3C`/`CH3` layout, user Settings,
 *   stereochemistry, reactions, S-groups, and editable `<text>` atom labels
 * - Avoids Indigo Cairo glyph outlining, `"Chiral"` artifacts, and label collisions
 * - Eliminates all selection halos, hover plates, valence warnings, and scrollbars
 * - Normalizes coordinates to `40` SVG user units per bond (matching svguest's
 *   ACS `5.08 mm / 14.4 pt` canonical bond scale across all released versions)
 */
export function serializeStructToSvg(
  ketcher: Ketcher,
  sourceStruct: Struct,
  margin = 8,
): string | null {
  if (typeof document === 'undefined' || !document.body) return null;
  if (!sourceStruct || typeof sourceStruct.clone !== 'function') {
    return null;
  }

  const editor = ketcher.editor as unknown as MicroEditorLike | undefined;
  const liveRender = editor?.render;

  let settingsFromService: Record<string, unknown> = {};
  try {
    if (ketcher.settingsService) {
      const rawSettings = ketcher.settingsService.getSettings() as unknown as Record<
        string,
        unknown
      >;
      // Render expects form-cased StereoLabelStyleType ('Iupac'|'Classic'|'On'|'Off'),
      // whereas SettingsService stores core casing ('IUPAC'|'classic'|'On-Atoms'|'off').
      settingsFromService = normalizeSettingsForForm(rawSettings) as Record<
        string,
        unknown
      >;
    }
  } catch {
    // Ignore if SettingsService is unavailable
  }

  const mergedSettings: Record<string, unknown> = {
    ...(liveRender?.userOptions ?? {}),
    ...(liveRender?.options ?? {}),
    ...settingsFromService,
  };

  const rawBondPx = toPxExact(
    mergedSettings.bondLength,
    mergedSettings.bondLengthUnit,
    CANONICAL_BOND_UNITS,
  );
  const scaleRatio = CANONICAL_BOND_UNITS / rawBondPx;

  // Raphael's attr('font-size', v) uses parseInt internally, so round cleanly here.
  const fontszInPx = Math.max(
    1,
    Math.round(
      toPxExact(mergedSettings.fontsz, mergedSettings.fontszUnit, 13) * scaleRatio,
    ),
  );
  const fontszsubInPx = Math.max(
    1,
    Math.round(
      toPxExact(mergedSettings.fontszsub, mergedSettings.fontszsubUnit, 10) *
        scaleRatio,
    ),
  );
  const bondThicknessInPx =
    toPxExact(mergedSettings.bondThickness, mergedSettings.bondThicknessUnit, 2) *
    scaleRatio;
  const stereoBondWidthInPx =
    toPxExact(
      mergedSettings.stereoBondWidth,
      mergedSettings.stereoBondWidthUnit,
      6,
    ) * scaleRatio;

  const rawBondSpacing = Number(mergedSettings.bondSpacing);
  const bondSpacingPct =
    Number.isFinite(rawBondSpacing) && rawBondSpacing > 0 ? rawBondSpacing : 18;
  const bondSpacingInPx = (bondSpacingPct / 100) * CANONICAL_BOND_UNITS;

  const hashSpacingRawPx = toPxExact(
    mergedSettings.hashSpacing,
    mergedSettings.hashSpacingUnit,
    1.2,
  );

  const defaultFontFamily = extractFontFamilyName(mergedSettings.font);
  const canonicalFont = `30px ${defaultFontFamily}`;

  const host = document.createElement('div');
  host.style.cssText =
    'position:fixed;left:-99999px;top:-99999px;width:4000px;height:4000px;visibility:hidden;pointer-events:none;overflow:visible;';
  document.body.appendChild(host);

  try {
    const baseOpts: Partial<RenderOptions> = {
      ...(mergedSettings as Partial<RenderOptions>),
      width: 4000,
      height: 4000,
      zoom: 1,
      autoScale: false,
      downScale: false,
      showValenceWarnings: false,
      font: canonicalFont,
      bondLength: CANONICAL_BOND_UNITS,
      bondLengthUnit: 'px' as RenderOptions['bondLengthUnit'],
      microModeScale: CANONICAL_BOND_UNITS,
    };

    const offscreenRender = new Render(host, baseOpts);

    // Apply exact unrounded proportional floats before layout so 14.4 pt ACS
    // metrics do not suffer 19 px integer rounding.
    const ro = offscreenRender.options as unknown as Record<string, unknown>;
    ro.microModeScale = CANONICAL_BOND_UNITS;
    ro.bondLength = CANONICAL_BOND_UNITS;
    ro.bondLengthUnit = 'px';
    ro.lineWidth = CANONICAL_BOND_UNITS / 20;
    ro.font = canonicalFont;
    ro.fontszInPx = fontszInPx;
    ro.fontszsubInPx = fontszsubInPx;
    ro.subFontSize = fontszsubInPx;
    ro.fontRLabel = fontszInPx * 1.2;
    ro.fontRLogic = fontszInPx * 0.7;
    ro.bondSpacingInPx = bondSpacingInPx;
    ro.bondSpace = bondSpacingInPx;
    ro.bondThicknessInPx = bondThicknessInPx;
    ro.stereoBondWidthInPx = stereoBondWidthInPx;
    ro.stereoBond = stereoBondWidthInPx;
    ro.hashSpacingInPx = hashSpacingRawPx;
    ro.showValenceWarnings = false;
    ro.lineattr = {
      ...(typeof ro.lineattr === 'object' && ro.lineattr
        ? (ro.lineattr as Record<string, unknown>)
        : {}),
      stroke: '#000000',
      'stroke-width': bondThicknessInPx,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    };

    const structClone = sourceStruct.clone();
    if (
      typeof (structClone as unknown as { prepareLoopStructure?: () => void })
        .prepareLoopStructure === 'function'
    ) {
      (
        structClone as unknown as { prepareLoopStructure: () => void }
      ).prepareLoopStructure();
    }

    offscreenRender.setMolecule(structClone, false);

    // Destroy scrollbar rects if ScrollbarContainer attached any
    const scrollContainer = (
      offscreenRender as unknown as { scrollbar?: { destroy?: () => void } }
    ).scrollbar;
    scrollContainer?.destroy?.();
    offscreenRender.unobserveCanvasResize?.();

    const canvas = (
      offscreenRender.paper as unknown as { canvas?: SVGSVGElement }
    )?.canvas;
    if (!canvas || canvas.tagName.toLowerCase() !== 'svg') {
      return null;
    }

    // Prune boilerplate, layer sentinels, and hidden nodes directly while mounted
    // so getBBox() measures only real visible graphics.
    const allNodes = Array.from(canvas.querySelectorAll('*'));
    for (const node of allNodes) {
      if (!node.isConnected) continue;
      if (node.closest('defs, clipPath, mask')) continue;
      if (isHiddenOrSentinelNode(node)) {
        node.remove();
      }
    }

    // Normalize attributes on remaining graphic nodes (keep live DOM mounted for getBBox)
    for (const node of Array.from(canvas.querySelectorAll('*'))) {
      const tag = node.tagName.toLowerCase();
      if (tag === 'defs' || node.closest('defs')) continue;
      normalizeMoleculeSvgElement(node, defaultFontFamily);
    }

    // Remove unused defs or empty <defs>
    const referencedIds = collectReferencedIds(canvas);
    canvas.querySelectorAll('defs').forEach((defsEl) => {
      Array.from(defsEl.children).forEach((child) => {
        const id = child.getAttribute('id');
        if (!id || !referencedIds.has(id)) {
          child.remove();
        }
      });
      if (defsEl.children.length === 0) {
        defsEl.remove();
      }
    });

    // Compute tight union bounding box across all visible children
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let visibleCount = 0;

    for (const child of Array.from(canvas.children)) {
      const tag = child.tagName.toLowerCase();
      if (tag === 'defs' || tag === 'style' || tag === 'title' || tag === 'desc') {
        continue;
      }
      visibleCount += 1;
      try {
        const bbox = (child as SVGGraphicsElement).getBBox();
        if (
          bbox &&
          Number.isFinite(bbox.x) &&
          Number.isFinite(bbox.y) &&
          Number.isFinite(bbox.width) &&
          Number.isFinite(bbox.height) &&
          (bbox.width > 0 || bbox.height > 0)
        ) {
          minX = Math.min(minX, bbox.x);
          minY = Math.min(minY, bbox.y);
          maxX = Math.max(maxX, bbox.x + bbox.width);
          maxY = Math.max(maxY, bbox.y + bbox.height);
        }
      } catch {
        // Ignore non-renderable SVG elements
      }
    }

    if (
      visibleCount === 0 ||
      !Number.isFinite(minX) ||
      !Number.isFinite(minY) ||
      !Number.isFinite(maxX) ||
      !Number.isFinite(maxY) ||
      maxX - minX <= 0 ||
      maxY - minY <= 0
    ) {
      return null;
    }

    const pad = Math.max(margin, bondThicknessInPx + 2);
    const vx = minX - pad;
    const vy = minY - pad;
    const vw = maxX - minX + pad * 2;
    const vh = maxY - minY + pad * 2;

    // Build a clean root <svg> without Raphael wrapper attributes
    const exportSvg = document.createElementNS(SVG_NS, 'svg');
    exportSvg.setAttribute('xmlns', SVG_NS);
    exportSvg.setAttribute('width', formatSvgNum(vw));
    exportSvg.setAttribute('height', formatSvgNum(vh));
    exportSvg.setAttribute(
      'viewBox',
      `${formatSvgNum(vx)} ${formatSvgNum(vy)} ${formatSvgNum(vw)} ${formatSvgNum(vh)}`,
    );

    for (const child of Array.from(canvas.children)) {
      exportSvg.appendChild(child.cloneNode(true));
    }

    // Preserve xlink namespace only if actually referenced
    const serialized = new XMLSerializer().serializeToString(exportSvg);
    if (!serialized || !serialized.includes('<svg')) {
      return null;
    }
    return serialized;
  } catch (err) {
    console.warn('[svguest_ketcher] Off-screen molecule SVG export failed, falling back to Indigo:', err);
    return null;
  } finally {
    host.remove();
  }
}

export function serializeMoleculesSvg(
  ketcher: Ketcher,
  margin = 8,
): string | null {
  const editor = ketcher.editor as unknown as MicroEditorLike | undefined;
  const liveRender = editor?.render;
  const liveStruct = liveRender?.ctab?.molecule ?? editor?.struct?.() ?? null;
  if (!liveStruct || typeof liveStruct.clone !== 'function') {
    return null;
  }
  return serializeStructToSvg(ketcher, liveStruct, margin);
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
  } else if (!isMacro) {
    svg = serializeMoleculesSvg(ketcher, 8);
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
