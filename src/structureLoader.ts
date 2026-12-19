import { ChemicalMimeType, type Ketcher } from 'ketcher-core';
import { ketContainsMacromolecules } from './svgExport';

const HELM_REGEX = /^(?:PEPTIDE|RNA|DNA|CHEM|BLOB)\d+\{[\s\S]*\}\$/;

function isHelmString(value: string): boolean {
  return HELM_REGEX.test(value.trim());
}

function isFastaString(value: string): boolean {
  return value.trim().startsWith('>');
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

function waitForPolymerMode(expected: boolean, timeoutMs = 4000): Promise<void> {
  return new Promise((resolve) => {
    const started = Date.now();
    const check = () => {
      if (Boolean(window.isPolymerEditorTurnedOn) === expected) {
        // Allow one animation frame for React layout/Canvas mount
        requestAnimationFrame(() => resolve());
        return;
      }
      if (Date.now() - started >= timeoutMs) {
        resolve();
        return;
      }
      setTimeout(check, 25);
    };
    check();
  });
}

export async function ensureEditorMode(
  ketcher: Ketcher,
  wantMacro: boolean,
): Promise<void> {
  const current = Boolean(window.isPolymerEditorTurnedOn);
  if (current === wantMacro) return;

  if (wantMacro && typeof ketcher.switchToMacromoleculesMode === 'function') {
    ketcher.switchToMacromoleculesMode();
    await waitForPolymerMode(true);
  } else if (
    !wantMacro &&
    typeof ketcher.switchToMoleculesMode === 'function'
  ) {
    ketcher.switchToMoleculesMode();
    await waitForPolymerMode(false);
  }
}

/**
 * Load SMILES, InChI, Molfile, KET, FASTA, IDT, or HELM into Ketcher,
 * automatically handling Macromolecules mode round-tripping and HELM/FASTA formats.
 */
export async function loadStructureIntoKetcher(
  ketcher: Ketcher,
  rawInput: string,
): Promise<void> {
  const input = rawInput.trim();
  if (!input) {
    await ketcher.setMolecule('');
    return;
  }

  // KET JSON with macromolecules -> ensure Macromolecules mode is active so
  // monomers round-trip faithfully in Monomer/Ribbon view.
  if (input.startsWith('{') && ketContainsMacromolecules(input)) {
    await ensureEditorMode(ketcher, true);
    await ketcher.setMolecule(input);
    return;
  }

  // HELM notation
  if (isHelmString(input)) {
    if (window.isPolymerEditorTurnedOn) {
      try {
        const converted = await ketcher.structService.convert({
          struct: input,
          input_format: ChemicalMimeType.HELM,
          output_format: ChemicalMimeType.KET,
        });
        await ketcher.setMolecule(converted.struct);
        return;
      } catch {
        // Fall through to direct setMolecule / setHelm
      }
    }

    if (typeof ketcher.setHelm === 'function' && !window.isPolymerEditorTurnedOn) {
      await ketcher.setHelm(input);
      return;
    }

    await ketcher.setMolecule(input);
    return;
  }

  // FASTA notation -> switch to Macromolecules mode & convert via Indigo if needed
  if (isFastaString(input)) {
    await ensureEditorMode(ketcher, true);
    const seqType = inferFastaSequenceType(input);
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
      await ketcher.setMolecule(converted.struct);
      return;
    } catch {
      await ketcher.setMolecule(input);
      return;
    }
  }

  // Standard SMILES / InChI / Molfile / KET / IDT
  await ketcher.setMolecule(input);
}
