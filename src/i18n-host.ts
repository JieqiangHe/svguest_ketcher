import { i18n } from 'ketcher-react';
import type { HostLang } from './types';

export interface HostStrings {
  pastePlaceholder: string;
  loadButton: string;
  loadingLabel: string;
  macroExportLabel: string;
  macroMonomerSvg: string;
  macroChemicalSvg: string;
  insertButton: string;
  updateButton: string;
  exportingLabel: string;
  cancelButton: string;
  licensesButton: string;
  langToggleLabel: string;
  langToggleTitle: string;
  emptyCanvasToast: string;
  emptyPasteToast: string;
  loadedToast: string;
  loadFailedPrefix: string;
  exportFailedPrefix: string;
  drawerTitle: string;
  drawerSubtitle: string;
  drawerClose: string;
  drawerCorrespondingSource: string;
  drawerTabNotice: string;
  drawerTabApache: string;
  drawerTabThirdParty: string;
  shortcutHint: string;
}

const EN_STRINGS: HostStrings = {
  pastePlaceholder: 'Paste SMILES / InChI / Molfile / FASTA / HELM…',
  loadButton: 'Load',
  loadingLabel: 'Loading…',
  macroExportLabel: 'Export:',
  macroMonomerSvg: 'Monomer / Ribbon SVG',
  macroChemicalSvg: 'Chemical Structure SVG',
  insertButton: 'Insert into Canvas',
  updateButton: 'Update Structure',
  exportingLabel: 'Exporting…',
  cancelButton: 'Cancel',
  licensesButton: 'ⓘ Licenses',
  langToggleLabel: '中文',
  langToggleTitle: 'Switch UI language to Simplified Chinese',
  emptyCanvasToast: 'Canvas is empty. Draw or load a structure before exporting.',
  emptyPasteToast: 'Enter a SMILES, InChI, Molfile, FASTA, or HELM string first.',
  loadedToast: 'Structure loaded.',
  loadFailedPrefix: 'Failed to load structure: ',
  exportFailedPrefix: 'Failed to export structure: ',
  drawerTitle: 'Open-Source Licenses & Legal Notices',
  drawerSubtitle:
    'Independent Apache-2.0 sandboxed integration of EPAM Ketcher & Indigo for svguest (not affiliated with or endorsed by EPAM Systems, Inc.).',
  drawerClose: 'Close',
  drawerCorrespondingSource: 'Corresponding Source Archives (GitHub Releases)',
  drawerTabNotice: 'NOTICE & Modifications',
  drawerTabApache: 'Apache-2.0 License',
  drawerTabThirdParty: 'Third-Party Licenses',
  shortcutHint: 'Ctrl/Cmd + Enter',
};

const ZH_STRINGS: HostStrings = {
  pastePlaceholder: '粘贴 SMILES / InChI / Molfile / FASTA / HELM…',
  loadButton: '加载',
  loadingLabel: '加载中…',
  macroExportLabel: '导出样式：',
  macroMonomerSvg: '单体 / 序列 SVG',
  macroChemicalSvg: '化学结构 SVG',
  insertButton: '插入画布',
  updateButton: '更新结构',
  exportingLabel: '导出中…',
  cancelButton: '取消',
  licensesButton: 'ⓘ 开源许可',
  langToggleLabel: 'EN',
  langToggleTitle: '切换界面语言为 English',
  emptyCanvasToast: '画布为空，请先绘制或加载结构后再导出。',
  emptyPasteToast: '请先输入 SMILES、InChI、Molfile、FASTA 或 HELM 字符串。',
  loadedToast: '结构已加载。',
  loadFailedPrefix: '加载结构失败：',
  exportFailedPrefix: '导出结构失败：',
  drawerTitle: '开源许可与法律声明',
  drawerSubtitle:
    '本项目为面向 svguest 的独立 Apache-2.0 沙盒集成（基于 EPAM Ketcher 与 Indigo，与 EPAM Systems, Inc. 无关联亦未获其背书）。',
  drawerClose: '关闭',
  drawerCorrespondingSource: '对应源代码归档（GitHub Releases）',
  drawerTabNotice: 'NOTICE 与修改声明',
  drawerTabApache: 'Apache-2.0 许可证',
  drawerTabThirdParty: '第三方开源许可',
  shortcutHint: 'Ctrl/Cmd + Enter',
};

export function normalizeLang(raw: string | undefined | null): HostLang {
  if (!raw) return 'en';
  const lower = raw.trim().toLowerCase();
  if (lower === 'zh' || lower.startsWith('zh-') || lower.startsWith('zh_')) {
    return 'zh';
  }
  return 'en';
}

export function toKetcherLocale(lang: HostLang): 'en' | 'zh-CN' {
  return lang === 'zh' ? 'zh-CN' : 'en';
}

export function getHostStrings(lang: HostLang): HostStrings {
  return lang === 'zh' ? ZH_STRINGS : EN_STRINGS;
}

export async function applyKetcherLanguage(lang: HostLang): Promise<void> {
  const target = toKetcherLocale(lang);
  if (i18n && typeof i18n.changeLanguage === 'function') {
    if (i18n.language !== target) {
      await i18n.changeLanguage(target);
    }
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = target;
  }
}

export function subscribeKetcherLanguage(
  onChange: (lang: HostLang) => void,
): () => void {
  if (!i18n || typeof i18n.on !== 'function') {
    return () => {};
  }
  const handler = (lng: string) => {
    onChange(normalizeLang(lng));
  };
  i18n.on('languageChanged', handler);
  return () => {
    i18n.off('languageChanged', handler);
  };
}
