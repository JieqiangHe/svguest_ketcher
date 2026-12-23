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

  // Common benchmark small molecules & drugs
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
  {
    canonicalName: 'Ibuprofen',
    smiles: 'CC(C)CC1=CC=C(C=C1)C(C)C(=O)O',
    aliases: ['ibuprofen', '布洛芬', '15687-27-1'],
  },
  {
    canonicalName: 'Acetaminophen (Paracetamol)',
    smiles: 'CC(=O)NC1=CC=C(C=C1)O',
    aliases: ['acetaminophen', 'paracetamol', '对乙酰氨基酚', '扑热息痛', '103-90-2'],
  },
  {
    canonicalName: 'Metformin',
    smiles: 'CN(C)C(=N)NC(=N)N',
    aliases: ['metformin', '二甲双胍', '657-24-9'],
  },
  {
    canonicalName: 'Curcumin',
    smiles: 'COC1=C(C=CC(=C1)/C=C/C(=O)CC(=O)/C=C/C2=CC(=C(C=C2)O)OC)O',
    aliases: ['curcumin', '姜黄素', '458-37-7'],
  },
  {
    canonicalName: 'Artemisinin',
    smiles: 'C[C@@H]1CC[C@H]2[C@H](C)C(=O)O[C@@H]3O[C@@]4(C)CC[C@@H]1[C@]23OO4',
    aliases: ['artemisinin', '青蒿素', '63968-64-9'],
  },
  {
    canonicalName: 'Resveratrol',
    smiles: 'OC1=CC=C(/C=C/C2=CC(O)=CC(O)=C2)C=C1',
    aliases: ['resveratrol', 'trans-resveratrol', '白藜芦醇', '501-36-0'],
  },
  {
    canonicalName: 'Quercetin',
    smiles: 'O=C1C(O)=C(OC2=CC(O)=CC(O)=C12)C3=CC=C(O)C(O)=C3',
    aliases: ['quercetin', '槲皮素', '117-39-5'],
  },
  {
    canonicalName: 'Kaempferol',
    smiles: 'O=C1C(O)=C(OC2=CC(O)=CC(O)=C12)C3=CC=C(O)C=C3',
    aliases: ['kaempferol', '山奈酚', '520-18-3'],
  },
  {
    canonicalName: 'Naringenin',
    smiles: 'O=C1C[C@H](OC2=CC(O)=CC(O)=C12)C3=CC=C(O)C=C3',
    aliases: ['naringenin', '柚皮素', '480-41-1'],
  },
  {
    canonicalName: 'Cyanidin',
    smiles: 'OC1=CC(O)=C2C=C(O)C(=[O+]C2=C1)C3=CC=C(O)C(O)=C3',
    aliases: ['cyanidin', '矢车菊素', '528-58-5'],
  },
  {
    canonicalName: 'Gallic acid',
    smiles: 'O=C(O)C1=CC(O)=C(O)C(O)=C1',
    aliases: ['gallic acid', '没食子酸', '149-91-7'],
  },
  {
    canonicalName: 'Chlorogenic acid',
    smiles: 'O=C(O)[C@]1(O)C[C@@H](O)[C@@H](O)[C@H](OC(=O)/C=C/C2=CC(O)=C(O)C=C2)C1',
    aliases: ['chlorogenic acid', '绿原酸', '327-97-9'],
  },

  // Phenylpropanoid, shikimate & lignin precursors
  {
    canonicalName: 'Shikimic acid (Shikimate)',
    smiles: 'O=C(O)C1=C[C@@H](O)[C@@H](O)[C@H](O)C1',
    aliases: ['shikimate', 'shikimic acid', '莽草酸', '138-59-0'],
  },
  {
    canonicalName: 'Chorismic acid (Chorismate)',
    smiles: 'C=C(C(=O)O)O[C@@H]1C=C(C=C[C@H]1O)C(=O)O',
    aliases: ['chorismate', 'chorismic acid', '分支酸', '617-12-9'],
  },
  {
    canonicalName: 'trans-Cinnamic acid',
    smiles: 'O=C(O)/C=C/C1=CC=CC=C1',
    aliases: ['cinnamic acid', 'trans-cinnamic acid', 'cinnamate', '肉桂酸', '140-10-3'],
  },
  {
    canonicalName: 'p-Coumaric acid',
    smiles: 'O=C(O)/C=C/C1=CC=C(O)C=C1',
    aliases: ['p-coumaric acid', 'coumaric acid', '4-coumarate', 'p-coumarate', '对香豆酸', '501-98-4'],
  },
  {
    canonicalName: 'Caffeic acid',
    smiles: 'O=C(O)/C=C/C1=CC(O)=C(O)C=C1',
    aliases: ['caffeic acid', 'caffeate', '咖啡酸', '331-39-5'],
  },
  {
    canonicalName: 'Ferulic acid',
    smiles: 'COC1=CC(/C=C/C(=O)O)=CC=C1O',
    aliases: ['ferulic acid', 'ferulate', '阿魏酸', '1135-24-6'],
  },
  {
    canonicalName: 'Sinapic acid',
    smiles: 'COC1=CC(/C=C/C(=O)O)=CC(OC)=C1O',
    aliases: ['sinapic acid', 'sinapate', '芥子酸', '530-59-6'],
  },

  // Standard amino acids & primary nitrogen metabolites
  {
    canonicalName: 'Glycine',
    smiles: 'NCC(=O)O',
    aliases: ['glycine', 'gly', '甘氨酸', '56-40-6'],
  },
  {
    canonicalName: 'L-Alanine',
    smiles: 'C[C@H](N)C(=O)O',
    aliases: ['alanine', 'l-alanine', 'ala', '丙氨酸', '56-41-7'],
  },
  {
    canonicalName: 'L-Serine',
    smiles: 'N[C@@H](CO)C(=O)O',
    aliases: ['serine', 'l-serine', 'ser', '丝氨酸', '56-45-1'],
  },
  {
    canonicalName: 'L-Cysteine',
    smiles: 'N[C@@H](CS)C(=O)O',
    aliases: ['cysteine', 'l-cysteine', 'cys', '半胱氨酸', '52-90-4'],
  },
  {
    canonicalName: 'L-Methionine',
    smiles: 'CSCC[C@H](N)C(=O)O',
    aliases: ['methionine', 'l-methionine', 'met', '蛋氨酸', '甲硫氨酸', '63-68-3'],
  },
  {
    canonicalName: 'L-Glutamate (Glutamic acid)',
    smiles: 'N[C@@H](CCC(=O)O)C(=O)O',
    aliases: ['glutamate', 'glutamic acid', 'l-glutamate', 'l-glutamic acid', 'glu', '谷氨酸', '56-86-0'],
  },
  {
    canonicalName: 'L-Glutamine',
    smiles: 'NC(=O)CC[C@H](N)C(=O)O',
    aliases: ['glutamine', 'l-glutamine', 'gln', '谷氨酰胺', '56-85-9'],
  },
  {
    canonicalName: 'L-Aspartate (Aspartic acid)',
    smiles: 'N[C@@H](CC(=O)O)C(=O)O',
    aliases: ['aspartate', 'aspartic acid', 'l-aspartate', 'l-aspartic acid', 'asp', '天冬氨酸', '56-84-8'],
  },
  {
    canonicalName: 'L-Asparagine',
    smiles: 'NC(=O)C[C@H](N)C(=O)O',
    aliases: ['asparagine', 'l-asparagine', 'asn', '天冬酰胺', '70-47-3'],
  },
  {
    canonicalName: 'L-Phenylalanine',
    smiles: 'N[C@@H](CC1=CC=CC=C1)C(=O)O',
    aliases: ['phenylalanine', 'l-phenylalanine', 'phe', '苯丙氨酸', '63-91-2'],
  },
  {
    canonicalName: 'L-Tyrosine',
    smiles: 'N[C@@H](CC1=CC=C(O)C=C1)C(=O)O',
    aliases: ['tyrosine', 'l-tyrosine', 'tyr', '酪氨酸', '60-18-4'],
  },
  {
    canonicalName: 'L-Tryptophan',
    smiles: 'N[C@@H](CC1=CNC2=CC=CC=C12)C(=O)O',
    aliases: ['tryptophan', 'l-tryptophan', 'trp', '色氨酸', '73-22-3'],
  },
  {
    canonicalName: 'L-Lysine',
    smiles: 'NCCCC[C@H](N)C(=O)O',
    aliases: ['lysine', 'l-lysine', 'lys', '赖氨酸', '56-87-1'],
  },
  {
    canonicalName: 'L-Arginine',
    smiles: 'NC(=N)NCCC[C@H](N)C(=O)O',
    aliases: ['arginine', 'l-arginine', 'arg', '精氨酸', '74-79-3'],
  },
  {
    canonicalName: 'L-Histidine',
    smiles: 'N[C@@H](CC1=CNC=N1)C(=O)O',
    aliases: ['histidine', 'l-histidine', 'his', '组氨酸', '71-00-1'],
  },
  {
    canonicalName: 'L-Valine',
    smiles: 'CC(C)[C@H](N)C(=O)O',
    aliases: ['valine', 'l-valine', 'val', '缬氨酸', '72-18-4'],
  },
  {
    canonicalName: 'L-Leucine',
    smiles: 'CC(C)C[C@H](N)C(=O)O',
    aliases: ['leucine', 'l-leucine', 'leu', '亮氨酸', '61-90-5'],
  },
  {
    canonicalName: 'L-Isoleucine',
    smiles: 'CC[C@H](C)[C@H](N)C(=O)O',
    aliases: ['isoleucine', 'l-isoleucine', 'ile', '异亮氨酸', '73-32-5'],
  },
  {
    canonicalName: 'L-Threonine',
    smiles: 'C[C@@H](O)[C@H](N)C(=O)O',
    aliases: ['threonine', 'l-threonine', 'thr', '苏氨酸', '72-19-5'],
  },

  // Central carbon metabolism, nucleotides & signaling cofactors
  {
    canonicalName: 'S-Adenosyl-L-methionine (SAM)',
    smiles: 'C[S+](CC[C@H](N)C(=O)O)C[C@H]1O[C@@H](N2C=NC3=C(N)N=CN=C32)[C@H](O)[C@@H]1O',
    aliases: ['sam', 's-adenosylmethionine', 's-adenosyl-l-methionine', 'adomet', 's-腺苷甲硫氨酸', '29908-03-0'],
  },
  {
    canonicalName: 'Cyclic AMP (cAMP)',
    smiles: 'NC1=C2N=CN([C@@H]3O[C@@H]4COP(=O)(O)O[C@H]4[C@H]3O)C2=NC=N1',
    aliases: ['camp', 'cyclic amp', '3,5-cyclic amp', '环磷酸腺苷', '60-92-4'],
  },
  {
    canonicalName: 'Guanosine triphosphate (GTP)',
    smiles: 'NC1=NC2=C(N=CN2[C@@H]3O[C@H](COP(=O)(O)OP(=O)(O)OP(=O)(O)O)[C@@H](O)[C@H]3O)C(=O)N1',
    aliases: ['gtp', 'guanosine triphosphate', '三磷酸鸟苷', '86-01-1'],
  },
  {
    canonicalName: 'Guanosine diphosphate (GDP)',
    smiles: 'NC1=NC2=C(N=CN2[C@@H]3O[C@H](COP(=O)(O)OP(=O)(O)O)[C@@H](O)[C@H]3O)C(=O)N1',
    aliases: ['gdp', 'guanosine diphosphate', '二磷酸鸟苷', '146-91-8'],
  },
  {
    canonicalName: 'D-Glucose-6-phosphate (G6P)',
    smiles: 'O=P(O)(O)OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O',
    aliases: ['g6p', 'glucose-6-phosphate', 'glucose 6-phosphate', '6-磷酸葡萄糖', '56-73-5'],
  },
  {
    canonicalName: 'Phosphoenolpyruvate (PEP)',
    smiles: 'C=C(OP(=O)(O)O)C(=O)O',
    aliases: ['pep', 'phosphoenolpyruvate', 'phosphoenolpyruvic acid', '磷酸烯醇式丙酮酸', '138-08-9'],
  },
  {
    canonicalName: '3-Phosphoglycerate (3-PGA)',
    smiles: 'O=C(O)[C@H](O)COP(=O)(O)O',
    aliases: ['3-pga', '3pga', '3-phosphoglycerate', '3-phosphoglyceric acid', '3-磷酸甘油酸', '820-11-1'],
  },
  {
    canonicalName: 'Ribulose-1,5-bisphosphate (RuBP)',
    smiles: 'O=C(COP(=O)(O)O)[C@H](O)[C@H](O)COP(=O)(O)O',
    aliases: ['rubp', 'ribulose-1,5-bisphosphate', 'ribulose 1,5-bisphosphate', '1,5-二磷酸核酮糖', '24218-00-6'],
  },
  {
    canonicalName: 'L-Lactate (Lactic acid)',
    smiles: 'C[C@H](O)C(=O)O',
    aliases: ['lactate', 'lactic acid', 'l-lactate', 'l-lactic acid', '乳酸', '79-33-4'],
  },
  {
    canonicalName: 'Isocitrate (Isocitric acid)',
    smiles: 'O=C(O)C[C@@H](C(=O)O)[C@H](O)C(=O)O',
    aliases: ['isocitrate', 'isocitric acid', '异柠檬酸', '320-77-4'],
  },
  {
    canonicalName: 'Isopentenyl pyrophosphate (IPP)',
    smiles: 'CC(=C)CCOP(=O)(O)OP(=O)(O)O',
    aliases: ['ipp', 'isopentenyl pyrophosphate', 'isopentenyl diphosphate', '异戊烯基焦磷酸', '358-71-4'],
  },
  {
    canonicalName: 'Mevalonic acid (Mevalonate)',
    smiles: 'C[C@](O)(CCO)CC(=O)O',
    aliases: ['mevalonate', 'mevalonic acid', 'mva', '甲羟戊酸', '150-97-0'],
  },
  {
    canonicalName: 'Acetyl-CoA',
    smiles: 'CC(=O)SCCNC(=O)CCNC(=O)[C@H](O)C(C)(C)COP(=O)(O)OP(=O)(O)OC[C@H]1O[C@@H](N2C=NC3=C(N)N=CN=C32)[C@H](O)[C@@H]1OP(=O)(O)O',
    aliases: ['acetyl-coa', 'acetyl coa', 'acetyl coenzyme a', '乙酰辅酶a', '72-89-9'],
  },

  // Neurotransmitters, lipids & common lab molecules
  {
    canonicalName: 'Dopamine',
    smiles: 'NCCC1=CC(O)=C(O)C=C1',
    aliases: ['dopamine', '多巴胺', '51-61-6'],
  },
  {
    canonicalName: 'Serotonin (5-HT)',
    smiles: 'NCCC1=CNC2=C1C=C(O)C=C2',
    aliases: ['serotonin', '5-ht', '5-hydroxytryptamine', '血清素', '5-羟色胺', '50-67-9'],
  },
  {
    canonicalName: 'Acetylcholine',
    smiles: 'CC(=O)OCC[N+](C)(C)C',
    aliases: ['acetylcholine', 'ach', '乙酰胆碱', '51-84-3'],
  },
  {
    canonicalName: 'Cholesterol',
    smiles: 'C[C@H](CCCC(C)C)[C@H]1CC[C@@H]2[C@@]1(CC[C@H]3[C@H]2CC=C4[C@@]3(CC[C@@H](C4)O)C)C',
    aliases: ['cholesterol', '胆固醇', '57-88-5'],
  },
  {
    canonicalName: 'Glycerol',
    smiles: 'OCC(O)CO',
    aliases: ['glycerol', 'glycerin', '甘油', '丙三醇', '56-81-5'],
  },
  {
    canonicalName: 'Urea',
    smiles: 'NC(=O)N',
    aliases: ['urea', '尿素', '57-13-6'],
  },
  {
    canonicalName: 'Ethanol',
    smiles: 'CCO',
    aliases: ['ethanol', 'ethyl alcohol', '乙醇', '酒精', '64-17-5'],
  },
  {
    canonicalName: 'Acetic acid',
    smiles: 'CC(=O)O',
    aliases: ['acetic acid', 'acetate', '乙酸', '醋酸', '64-19-7'],
  },
  {
    canonicalName: 'Hydrogen peroxide',
    smiles: 'OO',
    aliases: ['hydrogen peroxide', 'h2o2', '过氧化氢', '双氧水', '7722-84-1'],
  },
  {
    canonicalName: 'DMSO (Dimethyl sulfoxide)',
    smiles: 'CS(=O)C',
    aliases: ['dmso', 'dimethyl sulfoxide', '二甲基亚砜', '67-68-5'],
  },
  {
    canonicalName: 'EDTA',
    smiles: 'O=C(O)CN(CCN(CC(=O)O)CC(=O)O)CC(=O)O',
    aliases: ['edta', 'ethylenediaminetetraacetic acid', '乙二胺四乙酸', '60-00-4'],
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

export function isDirectStructuredFormat(input: string): boolean {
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

export interface ResolvedQueryStructure {
  struct: string;
  source: 'builtin' | 'indigo' | 'pubchem';
  matchedName?: string;
}

/**
 * Stateless query resolver without mutating the visible Ketcher canvas:
 * 1. Built-in offline plant physiology & biochemistry SMILES table (0ms offline).
 * 2. Local Indigo / Ketcher parsing (KET, Molfile, InChI, SMILES, HELM, FASTA, IDT).
 * 3. Online PubChem name / CAS lookup fallback.
 */
export async function resolveQueryStructure(
  ketcher: Ketcher,
  rawQuery: string,
): Promise<ResolvedQueryStructure> {
  const query = rawQuery.trim();
  if (!query) {
    throw new Error('Query is empty');
  }

  // Step 1: Built-in offline biochemical & phytohormone table
  const builtin = lookupBuiltinMolecule(query);
  if (builtin) {
    return {
      struct: builtin.smiles,
      source: 'builtin',
      matchedName: builtin.canonicalName,
    };
  }

  // Step 2a: Direct structured chemical formats (KET, Molfile, InChI, HELM, FASTA, IDT)
  if (isDirectStructuredFormat(query)) {
    return { struct: query, source: 'indigo' };
  }

  // Step 2b: Try Indigo parsing for SMILES / SMARTS unless clearly a CAS number or multi-word name
  if (!isLikelyCasOrPlainName(query)) {
    try {
      const converted = await ketcher.structService.convert({
        struct: query,
        output_format: ChemicalMimeType.KET,
      });
      if (converted?.struct && converted.struct.trim().startsWith('{')) {
        return { struct: converted.struct, source: 'indigo' };
      }
    } catch {
      // Not valid SMILES/Indigo syntax -> fall through to PubChem lookup
    }
  }

  // Step 3: Online PubChem lookup by name or CAS
  const pubchemSmiles = await fetchSmilesFromPubChem(query);
  return {
    struct: pubchemSmiles,
    source: 'pubchem',
    matchedName: query,
  };
}

/**
 * Unified query resolver & loader into the interactive Ketcher canvas.
 */
export async function resolveAndLoadQuery(
  ketcher: Ketcher,
  rawQuery: string,
): Promise<QueryLoadResult> {
  const resolved = await resolveQueryStructure(ketcher, rawQuery);
  await loadStructureIntoKetcher(ketcher, resolved.struct);
  return {
    source: resolved.source,
    matchedName: resolved.matchedName,
  };
}
