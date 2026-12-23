import {
  ChemicalMimeType,
  KetSerializer,
  type Ketcher,
} from 'ketcher-core';
import { lookupBuiltinMolecule, resolveQueryStructure } from './moleculeLookup';
import {
  ensureEditorMode,
  isFastaString,
  isHelmString,
  isIdtString,
  loadStructureIntoKetcher,
} from './structureLoader';
import {
  exportStructureFromKetcher,
  isKetEmpty,
  ketContainsMacromolecules,
  parseKetSafe,
  safeCallString,
  safeGetKet,
  serializeStructToSvg,
  stripSvgWhiteBackground,
} from './svgExport';
import type {
  MacroExportStyle,
  QueryLoadSource,
  RenderBatchItem,
  RenderBatchItemResult,
} from './types';

function normalizeBatchError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function isMacroInput(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  return (
    isFastaString(s) ||
    isIdtString(s) ||
    isHelmString(s) ||
    (s.startsWith('{') && ketContainsMacromolecules(s))
  );
}

function ketHas2DCoords(ket: string): boolean {
  const doc = parseKetSafe(ket);
  if (!doc) return false;
  let atomCount = 0;
  for (const [key, val] of Object.entries(doc)) {
    if (key === 'root' || key === 'header' || !val || typeof val !== 'object') {
      continue;
    }
    const rec = val as Record<string, unknown>;
    if (rec.type !== 'molecule' || !Array.isArray(rec.atoms)) continue;
    for (const atom of rec.atoms) {
      atomCount += 1;
      const loc = (atom as { location?: unknown })?.location;
      if (
        Array.isArray(loc) &&
        loc.length >= 2 &&
        (Number(loc[0]) !== 0 || Number(loc[1]) !== 0)
      ) {
        return true;
      }
    }
  }
  return atomCount <= 1;
}

function waitFrames(count = 2): Promise<void> {
  return new Promise((resolve) => {
    const step = (remaining: number) => {
      if (remaining <= 0) {
        resolve();
        return;
      }
      let done = false;
      const next = () => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        step(remaining - 1);
      };
      const timer = window.setTimeout(next, 32);
      requestAnimationFrame(next);
    };
    step(count);
  });
}

async function layoutToKet(
  ketcher: Ketcher,
  struct: string,
  preserveExistingCoords: boolean,
): Promise<string> {
  const trimmed = struct.trim();
  if (!trimmed) {
    throw new Error('Empty structure');
  }

  // Direct KET with existing 2D coordinates -> preserve user layout
  if (preserveExistingCoords && trimmed.startsWith('{')) {
    if (ketContainsMacromolecules(trimmed) || ketHas2DCoords(trimmed)) {
      return trimmed;
    }
  }

  // Direct Molfile with existing 2D coordinates -> convert to KET without scrambling orientation
  if (preserveExistingCoords && !trimmed.startsWith('{')) {
    try {
      const converted = await ketcher.structService.convert(
        {
          struct: trimmed,
          output_format: ChemicalMimeType.KET,
        },
        {
          'dearomatize-on-load': true,
        },
      );
      if (converted?.struct && converted.struct.trim().startsWith('{')) {
        if (
          ketContainsMacromolecules(converted.struct) ||
          ketHas2DCoords(converted.struct)
        ) {
          return converted.struct;
        }
      }
    } catch {
      // Fall through to full Indigo 2D layout
    }
  }

  const laidOut = await ketcher.structService.layout(
    {
      struct: trimmed,
      output_format: ChemicalMimeType.KET,
    },
    {
      'dearomatize-on-load': true,
      'smart-layout': true,
    },
  );
  if (!laidOut?.struct || !laidOut.struct.trim().startsWith('{')) {
    throw new Error('Indigo layout returned empty KET');
  }
  return laidOut.struct;
}

async function renderSmallMoleculeStateless(
  ketcher: Ketcher,
  laidOutKet: string,
  meta: {
    key: string;
    source: QueryLoadSource | 'direct';
    matchedName?: string;
    fallbackSmiles?: string;
  },
): Promise<RenderBatchItemResult> {
  if (isKetEmpty(laidOutKet)) {
    throw new Error('Structure contains no atoms');
  }

  let svg: string | null = null;
  try {
    const struct = new KetSerializer().deserialize(laidOutKet);
    svg = serializeStructToSvg(ketcher, struct, 8);
  } catch {
    svg = null;
  }

  if (!svg) {
    const svgBlob = await ketcher.generateImage(laidOutKet, {
      outputFormat: 'svg',
    });
    svg = stripSvgWhiteBackground(await svgBlob.text());
  }

  if (!svg || !svg.includes('<svg')) {
    throw new Error('SVG rendering returned empty output');
  }

  const smiles =
    (await safeCallString(
      () =>
        ketcher.structService
          .convert({
            struct: laidOutKet,
            output_format: ChemicalMimeType.ExtendedSmiles,
          })
          .then((r) => r.struct),
      6000,
    )) ||
    meta.fallbackSmiles ||
    '';

  const molfile = await safeCallString(
    () =>
      ketcher.structService
        .convert({
          struct: laidOutKet,
          output_format: ChemicalMimeType.Mol,
        })
        .then((r) => r.struct),
    6000,
  );

  return {
    key: meta.key,
    ok: true,
    svg,
    ket: laidOutKet,
    smiles,
    molfile,
    isMacro: false,
    source: meta.source,
    matchedName: meta.matchedName,
  };
}

/**
 * Batch-render chemical structures and macromolecules for host automation
 * (e.g. svguest SVG Chat).
 *
 * - Small molecules & reactions run completely statelessly through Indigo's
 *   worker `layout()` + `KetSerializer.deserialize()` + off-screen Raphael
 *   `serializeStructToSvg()`, leaving the interactive Ketcher canvas untouched.
 * - Macromolecules (`FASTA`, `IDT`, `HELM`, macro KET) snapshot the interactive
 *   canvas once before rendering and restore it in `finally`.
 * - Per-item errors are returned in the result array rather than throwing or
 *   triggering UI toasts.
 */
export async function renderBatchItems(
  ketcher: Ketcher,
  items: RenderBatchItem[],
): Promise<RenderBatchItemResult[]> {
  const results: RenderBatchItemResult[] = [];
  let macroTouched = false;
  let prevMacro = false;
  let prevKet = '';

  const renderMacroItem = async (
    key: string,
    rawStruct: string,
    style: MacroExportStyle,
    source: QueryLoadSource | 'direct',
    matchedName?: string,
  ): Promise<RenderBatchItemResult> => {
    if (!macroTouched) {
      prevMacro = Boolean(window.isPolymerEditorTurnedOn);
      prevKet = await safeGetKet(ketcher).catch(() => '');
      macroTouched = true;
    }

    await loadStructureIntoKetcher(ketcher, rawStruct);
    if (style === 'monomer' && typeof ketcher.setMode === 'function') {
      try {
        ketcher.setMode('flex');
      } catch {
        // Ignore if flex mode is already active or unavailable
      }
    }
    await waitFrames(3);

    const exported = await exportStructureFromKetcher(ketcher, {
      isMacroMode: true,
      macroExportStyle: style,
    });
    return {
      key,
      ok: true,
      svg: exported.svg,
      ket: exported.ket,
      smiles: exported.smiles,
      molfile: exported.molfile,
      isMacro: true,
      source,
      matchedName,
    };
  };

  try {
    for (const item of items) {
      const key = typeof item?.key === 'string' && item.key ? item.key : '';
      const macroStyle: MacroExportStyle =
        item?.macroExportStyle === 'chemical' ? 'chemical' : 'monomer';

      try {
        const rawFasta =
          typeof item?.fasta === 'string' && item.fasta.trim()
            ? item.fasta.trim()
            : '';
        const normalizedFasta = rawFasta
          ? rawFasta.startsWith('>')
            ? rawFasta
            : `>Seq\n${rawFasta}`
          : '';
        const directMacro =
          normalizedFasta ||
          (typeof item?.idt === 'string' && item.idt.trim()) ||
          (typeof item?.helm === 'string' && item.helm.trim()) ||
          '';

        if (directMacro) {
          results.push(
            await renderMacroItem(key, directMacro, macroStyle, 'direct'),
          );
          continue;
        }

        const directKet =
          typeof item?.ket === 'string' && item.ket.trim() ? item.ket.trim() : '';
        if (directKet) {
          if (ketContainsMacromolecules(directKet)) {
            results.push(
              await renderMacroItem(key, directKet, macroStyle, 'direct'),
            );
          } else {
            const ket = await layoutToKet(ketcher, directKet, true);
            results.push(
              await renderSmallMoleculeStateless(ketcher, ket, {
                key,
                source: 'direct',
              }),
            );
          }
          continue;
        }

        const directMol =
          typeof item?.molfile === 'string' && item.molfile.trim()
            ? item.molfile.trim()
            : '';
        if (directMol) {
          const ket = await layoutToKet(ketcher, directMol, true);
          if (ketContainsMacromolecules(ket)) {
            results.push(await renderMacroItem(key, ket, macroStyle, 'direct'));
          } else {
            results.push(
              await renderSmallMoleculeStateless(ketcher, ket, {
                key,
                source: 'direct',
              }),
            );
          }
          continue;
        }

        const smiles =
          typeof item?.smiles === 'string' ? item.smiles.trim() : '';
        const query = typeof item?.query === 'string' ? item.query.trim() : '';

        if (!smiles && !query) {
          results.push({
            key,
            ok: false,
            error: 'Missing structure input',
          });
          continue;
        }

        // Prefer built-in stereochemistry when query matches the curated table
        // and no SMILES was given (or the provided SMILES omitted stereo markers).
        const builtin = query ? lookupBuiltinMolecule(query) : null;
        if (
          builtin &&
          (!smiles || (!/[@/\\]/.test(smiles) && /[@/\\]/.test(builtin.smiles)))
        ) {
          const ket = await layoutToKet(ketcher, builtin.smiles, false);
          results.push(
            await renderSmallMoleculeStateless(ketcher, ket, {
              key,
              source: 'builtin',
              matchedName: builtin.canonicalName,
              fallbackSmiles: builtin.smiles,
            }),
          );
          continue;
        }

        if (smiles) {
          if (isMacroInput(smiles)) {
            results.push(
              await renderMacroItem(key, smiles, macroStyle, 'direct'),
            );
            continue;
          }
          try {
            const ket = await layoutToKet(ketcher, smiles, false);
            if (ketContainsMacromolecules(ket)) {
              results.push(
                await renderMacroItem(key, ket, macroStyle, 'direct'),
              );
            } else {
              results.push(
                await renderSmallMoleculeStateless(ketcher, ket, {
                  key,
                  source: 'direct',
                  matchedName: query || undefined,
                  fallbackSmiles: smiles,
                }),
              );
            }
            continue;
          } catch (smilesErr) {
            if (!query) {
              throw smilesErr;
            }
            // Fall through to query resolver when supplied SMILES is invalid
          }
        }

        const resolved = await resolveQueryStructure(ketcher, query);
        if (isMacroInput(resolved.struct)) {
          results.push(
            await renderMacroItem(
              key,
              resolved.struct,
              macroStyle,
              resolved.source,
              resolved.matchedName,
            ),
          );
          continue;
        }

        const ket = await layoutToKet(
          ketcher,
          resolved.struct,
          resolved.struct.trim().startsWith('{'),
        );
        if (ketContainsMacromolecules(ket)) {
          results.push(
            await renderMacroItem(
              key,
              ket,
              macroStyle,
              resolved.source,
              resolved.matchedName,
            ),
          );
        } else {
          results.push(
            await renderSmallMoleculeStateless(ketcher, ket, {
              key,
              source: resolved.source,
              matchedName: resolved.matchedName,
              fallbackSmiles:
                !resolved.struct.trim().startsWith('{') &&
                !resolved.struct.includes('\n')
                  ? resolved.struct
                  : undefined,
            }),
          );
        }
      } catch (err) {
        results.push({
          key,
          ok: false,
          error: normalizeBatchError(err),
        });
      }
    }
  } finally {
    if (macroTouched) {
      try {
        if (prevKet && !isKetEmpty(prevKet)) {
          await loadStructureIntoKetcher(ketcher, prevKet);
        } else {
          await ensureEditorMode(ketcher, prevMacro, {
            clearBeforeSwitch: true,
          });
          await ketcher.setMolecule('');
        }
      } catch {
        // Best-effort canvas restoration
      }
    }
  }

  return results;
}
