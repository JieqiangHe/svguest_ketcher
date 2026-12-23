import {
  ChemicalMimeType,
  provideEditorInstance,
  type Ketcher,
} from 'ketcher-core';
import { isKetEmpty, ketContainsMacromolecules, safeGetKet } from './svgExport';

// Matches ketcher-core's EditorType numeric enum
const EDITOR_TYPE_MICROMOLECULES = 0;
const EDITOR_TYPE_MACROMOLECULES = 1;

interface CoreEditorLike {
  _type?: number;
  canvas?: SVGSVGElement;
  drawingEntitiesManager?: unknown;
  mode?: unknown;
}

const HELM_REGEX = /^(?:PEPTIDE|RNA|DNA|CHEM|BLOB)\d+\{[\s\S]*\}\$/;
const IDT_BASE_SEQ_REGEX = /^[ACGTUacgtu](\*[ACGTUacgtu])+$/;
const IDT_MOD_TOKEN_REGEX = /\/[35ir][A-Za-z0-9][A-Za-z0-9-]*\/?/;

export function isHelmString(value: string): boolean {
  return HELM_REGEX.test(value.trim());
}

export function isFastaString(value: string): boolean {
  return value.trim().startsWith('>');
}

export function isIdtString(value: string): boolean {
  const s = value.trim();
  return IDT_BASE_SEQ_REGEX.test(s) || IDT_MOD_TOKEN_REGEX.test(s);
}

function inferFastaSequenceType(fasta: string): 'RNA' | 'DNA' | 'PEPTIDE' {
  const lines = fasta.trim().split(/\r?\n/);
  const header = (lines[0] || '').toUpperCase();
  if (header.includes('RNA')) return 'RNA';
  if (header.includes('DNA')) return 'DNA';
  if (header.includes('PEPTIDE') || header.includes('PROT')) return 'PEPTIDE';

  const seq = lines
    .slice(1)
    .join('')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase();

  if (seq.length > 0 && /^[ACGU]+$/.test(seq) && seq.includes('U')) {
    return 'RNA';
  }
  if (seq.length > 0 && /^[ACGT]+$/.test(seq)) {
    return 'DNA';
  }
  return 'PEPTIDE';
}

function getCoreEditor(): CoreEditorLike | undefined {
  try {
    return provideEditorInstance() as CoreEditorLike | undefined;
  } catch {
    return undefined;
  }
}

function isMacroEditorReady(): boolean {
  if (!window.isPolymerEditorTurnedOn) return false;
  const editor = getCoreEditor();
  if (!editor) return false;
  if (editor._type !== EDITOR_TYPE_MACROMOLECULES) return false;
  if (!editor.drawingEntitiesManager || !editor.mode) return false;

  const canvas =
    editor.canvas ||
    (document.querySelector('#polymer-editor-canvas') as SVGSVGElement | null);
  return Boolean(canvas && canvas.querySelector('.drawn-structures'));
}

function isMicroEditorReady(ketcher?: Ketcher): boolean {
  if (window.isPolymerEditorTurnedOn) return false;
  const editor = getCoreEditor();
  if (editor && editor._type !== EDITOR_TYPE_MICROMOLECULES) {
    return false;
  }
  if (ketcher && typeof ketcher.editor?.struct !== 'function') {
    return false;
  }
  const microCanvas = document.querySelector(
    '[data-testid="ketcher-canvas"], .Ketcher-root svg',
  );
  return Boolean(microCanvas);
}

function isCurrentlyMacroMode(): boolean {
  if (window.isPolymerEditorTurnedOn) return true;
  const editor = getCoreEditor();
  return editor?._type === EDITOR_TYPE_MACROMOLECULES;
}

function waitAnimationFrames(count = 2): Promise<void> {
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

function waitForPolymerMode(
  expected: boolean,
  ketcher?: Ketcher,
  timeoutMs = 8000,
): Promise<void> {
  return new Promise((resolve) => {
    const started = Date.now();
    const check = () => {
      const ready = expected
        ? isMacroEditorReady()
        : isMicroEditorReady(ketcher);

      if (ready) {
        void waitAnimationFrames(2).then(resolve);
        return;
      }
      if (Date.now() - started >= timeoutMs) {
        void waitAnimationFrames(1).then(resolve);
        return;
      }
      window.setTimeout(check, 25);
    };
    check();
  });
}

export async function ensureEditorMode(
  ketcher: Ketcher,
  wantMacro: boolean,
  options?: { clearBeforeSwitch?: boolean },
): Promise<void> {
  const currentFlag = Boolean(window.isPolymerEditorTurnedOn);
  const currentType = getCoreEditor()?._type;
  const alreadyInTarget = wantMacro
    ? currentFlag && currentType === EDITOR_TYPE_MACROMOLECULES && isMacroEditorReady()
    : !currentFlag &&
      (currentType === undefined || currentType === EDITOR_TYPE_MICROMOLECULES) &&
      isMicroEditorReady(ketcher);

  if (alreadyInTarget) return;

  const needsToggle = wantMacro !== currentFlag;
  if (needsToggle && options?.clearBeforeSwitch) {
    // Clear stale structures before toggling modes so Ketcher does not convert
    // an unrelated previous small molecule / macromolecule across editors.
    try {
      await ketcher.setMolecule('');
    } catch {
      // Ignore clear errors during transition
    }
  }

  if (wantMacro && !currentFlag && typeof ketcher.switchToMacromoleculesMode === 'function') {
    ketcher.switchToMacromoleculesMode();
  } else if (
    !wantMacro &&
    currentFlag &&
    typeof ketcher.switchToMoleculesMode === 'function'
  ) {
    ketcher.switchToMoleculesMode();
  }

  await waitForPolymerMode(wantMacro, ketcher);
}

async function setMoleculeWithVerify(
  ketcher: Ketcher,
  structStr: string,
  wantMacro: boolean,
): Promise<void> {
  await ketcher.setMolecule(structStr);
  if (!structStr.trim()) return;

  const ketAfter = await safeGetKet(ketcher).catch(() => '');
  if (!isKetEmpty(ketAfter)) return;

  // Retry once after waiting for the active editor store/model to settle
  await waitForPolymerMode(wantMacro, ketcher);
  await new Promise<void>((resolve) => window.setTimeout(resolve, 80));
  await ketcher.setMolecule(structStr);
}

/**
 * Load SMILES, InChI, Molfile, KET, FASTA, IDT, or HELM into Ketcher,
 * automatically handling Macromolecules/Molecules mode transitions and round-trips.
 */
export async function loadStructureIntoKetcher(
  ketcher: Ketcher,
  rawInput: string,
): Promise<void> {
  const input = rawInput.trim();

  // Empty load (e.g. "new blank small molecule"): return to Molecules mode if needed and clear
  if (!input) {
    if (isCurrentlyMacroMode()) {
      await ensureEditorMode(ketcher, false, { clearBeforeSwitch: true });
    }
    await ketcher.setMolecule('');
    return;
  }

  // KET JSON with macromolecules -> ensure Macromolecules editor & model are fully mounted
  if (input.startsWith('{') && ketContainsMacromolecules(input)) {
    await ensureEditorMode(ketcher, true, { clearBeforeSwitch: true });
    await setMoleculeWithVerify(ketcher, input, true);
    return;
  }

  // HELM notation
  if (isHelmString(input)) {
    if (isCurrentlyMacroMode()) {
      await ensureEditorMode(ketcher, true);
      try {
        const converted = await ketcher.structService.convert({
          struct: input,
          input_format: ChemicalMimeType.HELM,
          output_format: ChemicalMimeType.KET,
        });
        await setMoleculeWithVerify(ketcher, converted.struct, true);
        return;
      } catch {
        // Fall through to direct setMolecule
      }
      await setMoleculeWithVerify(ketcher, input, true);
      return;
    }

    if (typeof ketcher.setHelm === 'function') {
      await ketcher.setHelm(input);
      return;
    }

    await setMoleculeWithVerify(ketcher, input, false);
    return;
  }

  // FASTA notation -> convert via Indigo first, then switch cleanly to Macromolecules mode
  if (isFastaString(input)) {
    const seqType = inferFastaSequenceType(input);
    let payloadToLoad = input;
    try {
      const converted = await ketcher.structService.convert(
        {
          struct: input,
          input_format: ChemicalMimeType.FASTA,
          output_format: ChemicalMimeType.KET,
        },
        {
          'sequence-type': seqType,
        } as Record<string, string>,
      );
      if (converted?.struct) {
        payloadToLoad = converted.struct;
      }
    } catch {
      // Fall back to direct FASTA input
    }
    await ensureEditorMode(ketcher, true, { clearBeforeSwitch: true });
    await setMoleculeWithVerify(ketcher, payloadToLoad, true);
    return;
  }

  // IDT oligonucleotide notation -> load in Macromolecules mode
  if (isIdtString(input)) {
    await ensureEditorMode(ketcher, true, { clearBeforeSwitch: true });
    await setMoleculeWithVerify(ketcher, input, true);
    return;
  }

  // Standard small molecule (SMILES / InChI / Molfile / non-macromolecule KET):
  // ensure we switch back to Molecules mode when reusing a hot iframe from macro mode.
  if (isCurrentlyMacroMode()) {
    await ensureEditorMode(ketcher, false, { clearBeforeSwitch: true });
  }
  await setMoleculeWithVerify(ketcher, input, false);
}
