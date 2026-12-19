import { ChemicalMimeType, type Ketcher } from 'ketcher-core';
import {
  isFastaString,
  isHelmString,
  isIdtString,
  loadStructureIntoKetcher,
} from './structureLoader';

export interface BuiltinMoleculeEntry {
  canonicalName: string;
  smiles: string;
  aliases: string[];
}

export interface QueryLoadResult {
  source: 'builtin' | 'indigo' | 'pubchem';
  matchedName?: string;
}

/**
 * Built-in offline SMILES lookup table for high-frequency plant physiology,
 * phytohormone, redox, energy-carrier, and primary metabolism small molecules.
 * Enables 0ms offline loading for common names, abbreviations, and CAS numbers.
 */
export const BUILTIN_MOLECULES: readonly BuiltinMoleculeEntry[] = [
  // Phytohormones & plant signaling
  {
    canonicalName: 'Abscisic acid (ABA)',
    smiles: 'CC1=CC(=O)CC([C@]1(/C=C/C(=C\\C(=O)O)/C)O)(C)C',
    aliases: ['aba', 'abscisic acid', '(+)-abscisic acid', '(s)-aba', 's-aba', '脱落酸', '21293-29-8'],
  },
  {
    canonicalName: 'Indole-3-acetic acid (IAA)',
    smiles: 'C1=CC=C2C(=C1)C(=CN2)CC(=O)O',
    aliases: ['iaa', 'indole-3-acetic acid', 'indoleacetic acid', 'auxin', '吲哚乙酸', '生长素', '87-51-4'],
  },
  {
    canonicalName: 'Indole-3-butyric acid (IBA)',
    smiles: 'C1=CC=C2C(=C1)C(=CN2)CCCC(=O)O',
    aliases: ['iba', 'indole-3-butyric acid', 'indolebutyric acid', '吲哚丁酸', '133-32-4'],
  },
  {
    canonicalName: '1-Naphthaleneacetic acid (NAA)',
    smiles: 'C1=CC=C2C(=C1)C=CC=C2CC(=O)O',
    aliases: ['naa', '1-naphthaleneacetic acid', 'naphthaleneacetic acid', '萘乙酸', '86-87-3'],
  },
  {
    canonicalName: '2,4-Dichlorophenoxyacetic acid (2,4-D)',
    smiles: 'OC(=O)COc1ccc(Cl)cc1Cl',
    aliases: ['2,4-d', '2,4-dichlorophenoxyacetic acid', '94-75-7'],
  },
  {
    canonicalName: 'Gibberellic acid (GA3)',
    smiles: 'C[C@@]12[C@H](C=C[C@@]3([C@@H]1[C@@H]([C@]45[C@H]3CC[C@](C4)(C(=C)C5)O)C(=O)O)OC2=O)O',
    aliases: ['ga3', 'ga_3', 'gibberellic acid', 'gibberellin a3', 'gibberellin', '赤霉素', '赤霉酸', '77-06-5'],
  },
  {
    canonicalName: 'Gibberellin A4 (GA4)',
    smiles: 'C[C@@]12[C@H](CC[C@@]3([C@@H]1[C@@H]([C@]45[C@H]3CC[C@H](C4)C(=C)C5)C(=O)O)OC2=O)O',
    aliases: ['ga4', 'ga_4', 'gibberellin a4', '468-44-0'],
  },
  {
    canonicalName: 'Gibberellin A1 (GA1)',
    smiles: 'C[C@@]12[C@H](CC[C@@]3([C@@H]1[C@@H]([C@]45[C@H]3CC[C@](C4)(C(=C)C5)O)C(=O)O)OC2=O)O',
    aliases: ['ga1', 'ga_1', 'gibberellin a1', '545-97-1'],
  },
  {
    canonicalName: 'Jasmonic acid (JA)',
    smiles: 'CC/C=C\\C[C@@H]1[C@H](CCC1=O)CC(=O)O',
    aliases: ['ja', 'jasmonic acid', '(-)-jasmonic acid', '茉莉酸', '77026-92-7', '6894-38-8'],
  },
  {
    canonicalName: 'Methyl jasmonate (MeJA)',
    smiles: 'CC/C=C\\C[C@@H]1[C@H](CCC1=O)CC(=O)OC',
    aliases: ['meja', 'methyl jasmonate', '茉莉酸甲酯', '39924-52-2', '1211-29-6'],
  },
  {
    canonicalName: 'Jasmonoyl-L-isoleucine (JA-Ile)',
    smiles: 'CC/C=C\\C[C@H]1[C@H](CCC1=O)CC(=O)N[C@@H]([C@@H](C)CC)C(=O)O',
    aliases: ['ja-ile', 'jaile', 'jasmonoyl-l-isoleucine', 'jasmonoyl-isoleucine', '茉莉酸-异亮氨酸', '120330-93-0'],
  },
  {
    canonicalName: 'Salicylic acid (SA)',
    smiles: 'C1=CC=C(C(=C1)C(=O)O)O',
    aliases: ['sa', 'salicylic acid', '2-hydroxybenzoic acid', '水杨酸', '69-72-7'],
  },
  {
    canonicalName: 'Methyl salicylate (MeSA)',
    smiles: 'COC(=O)C1=CC=CC=C1O',
    aliases: ['mesa', 'methyl salicylate', '水杨酸甲酯', '119-36-8'],
  },
  {
    canonicalName: '1-Aminocyclopropane-1-carboxylic acid (ACC)',
    smiles: 'C1CC1(C(=O)O)N',
    aliases: ['acc', '1-aminocyclopropane-1-carboxylic acid', 'aminocyclopropane-1-carboxylic acid', '1-氨基环丙烷-1-羧酸', '22059-21-8'],
  },
  {
    canonicalName: 'Ethylene',
    smiles: 'C=C',
    aliases: ['ethylene', 'ethene', '乙烯', '74-85-1'],
  },
  {
    canonicalName: 'trans-Zeatin (tZ)',
    smiles: 'C/C(=C\\CNC1=NC=NC2=C1NC=N2)/CO',
    aliases: ['zeatin', 'tz', 'trans-zeatin', 'trans zeatin', '玉米素', '反式玉米素', '1637-39-4'],
  },
  {
    canonicalName: 'cis-Zeatin (cZ)',
    smiles: 'C/C(=C/CNC1=NC=NC2=C1NC=N2)/CO',
    aliases: ['cz', 'cis-zeatin', 'cis zeatin', '顺式玉米素', '32771-64-5'],
  },
  {
    canonicalName: 'Isopentenyladenine (iP)',
    smiles: 'CC(=CCNC1=NC=NC2=C1NC=N2)C',
    aliases: ['ip', '2ip', 'isopentenyladenine', 'n6-isopentenyladenine', '异戊烯基腺嘌呤', '2365-40-4'],
  },
  {
    canonicalName: '6-Benzylaminopurine (6-BA)',
    smiles: 'C1=CC=C(C=C1)CNC2=NC=NC3=C2NC=N3',
    aliases: ['6-ba', '6ba', 'bap', '6-benzylaminopurine', 'benzyladenine', '1214-39-7'],
  },
  {
    canonicalName: 'Brassinolide (BL)',
    smiles: 'C[C@H]([C@H]1CC[C@@H]2[C@@]1(CC[C@H]3[C@H]2C(=O)OC[C@@H]4[C@@]3(C[C@@H]([C@@H](C4)O)O)C)C)[C@@H]([C@H]([C@H](C)C(C)C)O)O',
    aliases: ['brassinolide', 'bl', 'brassinosteroid', '油菜素内酯', '芸苔素内酯', '72962-43-7'],
  },
  {
    canonicalName: '5-Deoxystrigol (Strigolactone)',
    smiles: 'CC1=C[C@H](OC1=O)O/C=C/2\\[C@@H]3C[C@@H]4C(CCC=C4[C@H]3OC2=O)(C)C',
    aliases: ['strigolactone', 'strigolactones', '5-deoxystrigol', '5ds', '独脚金内酯', '151716-18-6'],
  },
  {
    canonicalName: 'GR24 (Strigolactone analog)',
    smiles: 'CC1=C[C@H](OC1=O)O/C=C/2\\[C@@H]3CC4=CC=CC=C4[C@H]3OC2=O',
    aliases: ['gr24', 'rac-gr24', '76974-79-3'],
  },
  {
    canonicalName: 'Strigol',
    smiles: 'CC1=C[C@H](OC1=O)O/C=C/2\\[C@@H]3C[C@@H]4C(C[C@H](C=C4[C@H]3OC2=O)O)(C)C',
    aliases: ['strigol', '(+)-strigol', '11017-56-4'],
  },
  {
    canonicalName: 'Melatonin',
    smiles: 'CC(=O)NCCC1=CNC2=C1C=C(C=C2)OC',
    aliases: ['melatonin', '褪黑素', '73-31-4'],
  },

  // Nucleotides, cofactors & redox
  {
    canonicalName: 'Adenosine triphosphate (ATP)',
    smiles: 'C1=NC(=C2C(=N1)N(C=N2)[C@H]3[C@@H]([C@@H]([C@H](O3)COP(=O)(O)OP(=O)(O)OP(=O)(O)O)O)O)N',
    aliases: ['atp', 'adenosine triphosphate', 'adenosine 5-triphosphate', '三磷酸腺苷', '56-65-5'],
  },
  {
    canonicalName: 'Adenosine diphosphate (ADP)',
    smiles: 'C1=NC(=C2C(=N1)N(C=N2)[C@H]3[C@@H]([C@@H]([C@H](O3)COP(=O)(O)OP(=O)(O)O)O)O)N',
    aliases: ['adp', 'adenosine diphosphate', 'adenosine 5-diphosphate', '二磷酸腺苷', '58-64-0'],
  },
  {
    canonicalName: 'Adenosine monophosphate (AMP)',
    smiles: 'C1=NC(=C2C(=N1)N(C=N2)[C@H]3[C@@H]([C@@H]([C@H](O3)COP(=O)(O)O)O)O)N',
    aliases: ['amp', 'adenosine monophosphate', '一磷酸腺苷', '61-19-8'],
  },
  {
    canonicalName: 'NADH',
    smiles: 'C1C=CN(C=C1C(=O)N)[C@H]2[C@@H]([C@@H]([C@H](O2)COP(=O)(O)OP(=O)(O)OC[C@@H]3[C@H]([C@H]([C@@H](O3)N4C=NC5=C(N=CN=C54)N)O)O)O)O',
    aliases: ['nadh', 'nicotinamide adenine dinucleotide reduced', '58-68-4'],
  },
  {
    canonicalName: 'NADPH',
    smiles: 'C1C=CN(C=C1C(=O)N)[C@H]2[C@@H]([C@@H]([C@H](O2)COP(=O)(O)OP(=O)(O)OC[C@@H]3[C@H]([C@H]([C@@H](O3)N4C=NC5=C(N=CN=C54)N)OP(=O)(O)O)O)O)O',
    aliases: ['nadph', 'nicotinamide adenine dinucleotide phosphate reduced', '53-57-6'],
  },
  {
    canonicalName: 'NAD+',
    smiles: 'C1=CC(=C[N+](=C1)[C@H]2[C@@H]([C@@H]([C@H](O2)COP(=O)(O)OP(=O)(O)OC[C@@H]3[C@H]([C@H]([C@@H](O3)N4C=NC5=C(N=CN=C54)N)O)O)O)O)C(=O)N',
    aliases: ['nad+', 'nad', 'nicotinamide adenine dinucleotide', '53-84-9'],
  },
  {
    canonicalName: 'NADP+',
    smiles: 'C1=CC(=C[N+](=C1)[C@H]2[C@@H]([C@@H]([C@H](O2)COP(=O)(O)OP(=O)(O)OC[C@@H]3[C@H]([C@H]([C@@H](O3)N4C=NC5=C(N=CN=C54)N)OP(=O)(O)O)O)O)O)C(=O)N',
    aliases: ['nadp+', 'nadp', 'nicotinamide adenine dinucleotide phosphate', '53-59-8'],
  },
  {
    canonicalName: 'Glutathione (GSH)',
    smiles: 'C(CC(=O)N[C@@H](CS)C(=O)NCC(=O)O)[C@@H](C(=O)O)N',
    aliases: ['gsh', 'glutathione', 'reduced glutathione', '谷胱甘肽', '70-18-8'],
  },
  {
    canonicalName: 'L-Ascorbic acid (Ascorbate)',
    smiles: 'C([C@@H]([C@@H]1C(=C(C(=O)O1)O)O)O)O',
    aliases: ['ascorbate', 'ascorbic acid', 'l-ascorbic acid', 'vitamin c', 'asa', '抗坏血酸', '50-81-7'],
  },

  // Sugars, amino acids & TCA organic acids
  {
    canonicalName: 'D-Glucose',
    smiles: 'OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O',
    aliases: ['glucose', 'd-glucose', 'glc', '葡萄糖', '50-99-7'],
  },
  {
    canonicalName: 'Sucrose',
    smiles: 'OC[C@H]1O[C@H](O[C@]2(CO)O[C@H](CO)[C@@H](O)[C@@H]2O)[C@H](O)[C@@H](O)[C@@H]1O',
    aliases: ['sucrose', 'suc', '蔗糖', '57-50-1'],
  },
  {
    canonicalName: 'D-Fructose',
    smiles: 'OC[C@H]1O[C@](O)(CO)[C@@H](O)[C@@H]1O',
    aliases: ['fructose', 'd-fructose', 'fru', '果糖', '57-48-7'],
  },
  {
    canonicalName: 'L-Proline',
    smiles: 'O=C(O)[C@@H]1CCCN1',
    aliases: ['proline', 'l-proline', 'pro', '脯氨酸', '147-85-3'],
  },
  {
    canonicalName: 'L-Malate (Malic acid)',
    smiles: 'O=C(O)C[C@H](O)C(=O)O',
    aliases: ['malate', 'malic acid', 'l-malate', 'l-malic acid', '苹果酸', '97-67-6', '6915-15-7'],
  },
  {
    canonicalName: 'Citrate (Citric acid)',
    smiles: 'O=C(O)CC(O)(C(=O)O)CC(=O)O',
    aliases: ['citrate', 'citric acid', '柠檬酸', '77-92-9'],
  },
  {
    canonicalName: 'Pyruvate (Pyruvic acid)',
    smiles: 'CC(=O)C(=O)O',
    aliases: ['pyruvate', 'pyruvic acid', '丙酮酸', '127-17-3'],
  },
  {
    canonicalName: 'Succinate (Succinic acid)',
    smiles: 'O=C(O)CCC(=O)O',
    aliases: ['succinate', 'succinic acid', '琥珀酸', '110-15-6'],
  },
  {
    canonicalName: 'Fumarate (Fumaric acid)',
    smiles: 'O=C(O)/C=C/C(=O)O',
    aliases: ['fumarate', 'fumaric acid', '延胡索酸', '富马酸', '110-17-8'],
  },
  {
    canonicalName: 'Oxaloacetate (OAA)',
    smiles: 'O=C(O)CC(=O)C(=O)O',
    aliases: ['oxaloacetate', 'oxaloacetic acid', 'oaa', '草酰乙酸', '328-42-7'],
  },
  {
    canonicalName: 'Alpha-ketoglutarate (2-Oxoglutarate)',
    smiles: 'O=C(O)CCC(=O)C(=O)O',
    aliases: ['alpha-ketoglutarate', '2-oxoglutarate', 'akg', '2-og', 'α-酮戊二酸', '328-50-7'],
  },
  {
    canonicalName: 'GABA (gamma-Aminobutyric acid)',
    smiles: 'NCCCC(=O)O',
    aliases: ['gaba', 'gamma-aminobutyric acid', '4-aminobutanoic acid', '56-12-2'],
  },

  // Common benchmark small molecules
  {
    canonicalName: 'Aspirin',
    smiles: 'CC(=O)OC1=CC=CC=C1C(=O)O',
    aliases: ['aspirin', 'acetylsalicylic acid', '阿司匹林', '50-78-2'],
  },
  {
    canonicalName: 'Caffeine',
    smiles: 'CN1C=NC2=C1C(=O)N(C(=O)N2C)C',
    aliases: ['caffeine', '咖啡因', '58-08-2'],
  },
];

function normalizeQueryKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

const BUILTIN_INDEX: Map<string, BuiltinMoleculeEntry> = (() => {
  const map = new Map<string, BuiltinMoleculeEntry>();
  for (const entry of BUILTIN_MOLECULES) {
    map.set(normalizeQueryKey(entry.canonicalName), entry);
    for (const alias of entry.aliases) {
      map.set(normalizeQueryKey(alias), entry);
    }
  }
  return map;
})();

export function lookupBuiltinMolecule(query: string): BuiltinMoleculeEntry | null {
  const key = normalizeQueryKey(query);
  if (!key) return null;
  const direct = BUILTIN_INDEX.get(key);
  if (direct) return direct;
  // Also allow matching without hyphens/spaces for abbreviations like "JA Ile" or "2,4D"
  const compact = key.replace(/[\s_-]+/g, '');
  for (const entry of BUILTIN_MOLECULES) {
    for (const alias of entry.aliases) {
      if (alias.replace(/[\s_-]+/g, '') === compact && compact.length >= 2) {
        return entry;
      }
    }
  }
  return null;
}

function isDirectStructuredFormat(input: string): boolean {
  const s = input.trim();
  if (!s) return false;
  if (s.startsWith('{')) return true; // KET JSON
  if (s.includes('M  END') || s.includes('V2000') || s.includes('V3000')) return true; // Molfile / SDF
  if (s.startsWith('InChI=')) return true;
  if (isHelmString(s) || isFastaString(s) || isIdtString(s)) return true;
  return false;
}

function isLikelyCasOrPlainName(input: string): boolean {
  const s = input.trim();
  // CAS registry number e.g. 50-78-2
  if (/^\d{2,7}-\d{2}-\d$/.test(s)) return true;
  // Multi-word natural name (contains space, not multiline molfile/FASTA)
  if (!s.includes('\n') && /\s/.test(s)) return true;
  return false;
}

async function fetchSmilesFromPubChem(query: string, timeoutMs = 8000): Promise<string> {
  if (typeof fetch !== 'function') {
    throw new Error('Network fetch is unavailable in this environment');
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Offline mode: structure not found in built-in library');
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? window.setTimeout(() => controller.abort(), timeoutMs)
    : null;

  try {
    const encoded = encodeURIComponent(query.trim());
    const url = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encoded}/property/IsomericSMILES,CanonicalSMILES/JSON`;
    const resp = await fetch(url, {
      method: 'GET',
      signal: controller?.signal,
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) {
      throw new Error(`PubChem lookup returned HTTP ${resp.status}`);
    }
    const json = (await resp.json()) as {
      PropertyTable?: {
        Properties?: Array<{
          SMILES?: string;
          IsomericSMILES?: string;
          CanonicalSMILES?: string;
          ConnectivitySMILES?: string;
        }>;
      };
    };
    const prop = json?.PropertyTable?.Properties?.[0];
    const smiles =
      prop?.SMILES ||
      prop?.IsomericSMILES ||
      prop?.CanonicalSMILES ||
      prop?.ConnectivitySMILES ||
      '';
    if (!smiles.trim()) {
      throw new Error(`No structure found on PubChem for "${query}"`);
    }
    return smiles.trim();
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('PubChem lookup timed out');
    }
    throw err;
  } finally {
    if (timer !== null) {
      window.clearTimeout(timer);
    }
  }
}

/**
 * Unified query resolver & loader:
 * 1. Built-in offline plant physiology & biochemistry SMILES table (0ms offline).
 * 2. Local Indigo / Ketcher parsing (KET, Molfile, InChI, SMILES, HELM, FASTA, IDT).
 * 3. Online PubChem name / CAS lookup fallback.
 */
export async function resolveAndLoadQuery(
  ketcher: Ketcher,
  rawQuery: string,
): Promise<QueryLoadResult> {
  const query = rawQuery.trim();
  if (!query) {
    throw new Error('Query is empty');
  }

  // Step 1: Built-in offline biochemical & phytohormone table
  const builtin = lookupBuiltinMolecule(query);
  if (builtin) {
    await loadStructureIntoKetcher(ketcher, builtin.smiles);
    return {
      source: 'builtin',
      matchedName: builtin.canonicalName,
    };
  }

  // Step 2a: Direct structured chemical formats (KET, Molfile, InChI, HELM, FASTA, IDT)
  if (isDirectStructuredFormat(query)) {
    await loadStructureIntoKetcher(ketcher, query);
    return { source: 'indigo' };
  }

  // Step 2b: Try Indigo parsing for SMILES / SMARTS unless clearly a CAS number or multi-word name
  if (!isLikelyCasOrPlainName(query)) {
    try {
      const converted = await ketcher.structService.convert({
        struct: query,
        output_format: ChemicalMimeType.KET,
      });
      if (converted?.struct && converted.struct.trim().startsWith('{')) {
        await loadStructureIntoKetcher(ketcher, converted.struct);
        return { source: 'indigo' };
      }
    } catch {
      // Not valid SMILES/Indigo syntax -> fall through to PubChem lookup
    }
  }

  // Step 3: Online PubChem lookup by name or CAS
  const pubchemSmiles = await fetchSmilesFromPubChem(query);
  await loadStructureIntoKetcher(ketcher, pubchemSmiles);
  return {
    source: 'pubchem',
    matchedName: query,
  };
}
