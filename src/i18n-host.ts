import { i18n } from 'ketcher-react';
import type { HostLang } from './types';

export interface HostStrings {
  standaloneTitle: string;
  queryPlaceholder: string;
  loadButton: string;
  loadingLabel: string;
  copySvgButton: string;
  downloadSvgButton: string;
  svguestLinkLabel: string;
  aboutButton: string;
  emptyCanvasToast: string;
  emptyQueryToast: string;
  loadedToast: string;
  copiedSvgToast: string;
  copySvgFailedToast: string;
  downloadedSvgToast: string;
  loadFailedPrefix: string;
  exportFailedPrefix: string;
  aboutTitle: string;
  aboutSummary: string;
  aboutCredits: string;
  aboutLicenseLine: string;
  aboutReleasesLabel: string;
  aboutClose: string;
  aboutTabNotice: string;
  aboutTabApache: string;
  aboutTabThirdParty: string;
}

const EN_STRINGS: HostStrings = {
  standaloneTitle: 'Draw molecule',
  queryPlaceholder: 'SMILES, name or CAS',
  loadButton: 'Load',
  loadingLabel: 'Loading...',
  copySvgButton: 'Copy SVG',
  downloadSvgButton: 'Download SVG',
  svguestLinkLabel: 'svguest',
  aboutButton: 'About',
  emptyCanvasToast: 'Canvas is empty. Draw or load a structure first.',
  emptyQueryToast: 'Enter a SMILES, chemical name, or CAS number first.',
  loadedToast: 'Structure loaded.',
  copiedSvgToast: 'SVG copied to clipboard.',
  copySvgFailedToast: 'Clipboard write failed. Use Download SVG instead.',
  downloadedSvgToast: 'SVG downloaded.',
  loadFailedPrefix: 'Failed to load structure: ',
  exportFailedPrefix: 'Failed to export structure: ',
  aboutTitle: 'About svguest_ketcher',
  aboutSummary:
    'Independent Apache-2.0 chemical and macromolecular drawing module for svguest (not affiliated with or endorsed by EPAM Systems, Inc.).',
  aboutCredits:
    'Built on open-source EPAM Life Sciences Ketcher, Indigo, Miew, and Cairo integration.',
  aboutLicenseLine: 'License: Apache-2.0',
  aboutReleasesLabel: 'Releases and Corresponding Source',
  aboutClose: 'Close',
  aboutTabNotice: 'NOTICE',
  aboutTabApache: 'Apache-2.0',
  aboutTabThirdParty: 'Third-Party',
};

const ZH_STRINGS: HostStrings = {
  standaloneTitle: 'Draw molecule',
  queryPlaceholder: 'SMILES, name or CAS',
  loadButton: 'Load',
  loadingLabel: 'Loading...',
  copySvgButton: 'Copy SVG',
  downloadSvgButton: 'Download SVG',
  svguestLinkLabel: 'svguest',
  aboutButton: 'About',
  emptyCanvasToast: '画布为空，请先绘制或加载结构后再导出。',
  emptyQueryToast: '请先输入 SMILES、名称或 CAS 号。',
  loadedToast: '结构已加载。',
  copiedSvgToast: 'SVG 已复制到剪贴板。',
  copySvgFailedToast: '无法写入剪贴板，请使用 Download SVG。',
  downloadedSvgToast: 'SVG 已下载。',
  loadFailedPrefix: '加载结构失败：',
  exportFailedPrefix: '导出结构失败：',
  aboutTitle: '关于 svguest_ketcher',
  aboutSummary:
    '面向 svguest 的独立 Apache-2.0 化学与大分子绘图模块（与 EPAM Systems, Inc. 无关联亦未获其背书）。',
  aboutCredits:
    '基于 EPAM Life Sciences 开源的 Ketcher、Indigo、Miew 与 Cairo 集成构建。',
  aboutLicenseLine: '开源许可：Apache-2.0',
  aboutReleasesLabel: 'GitHub Releases 与对应源码归档',
  aboutClose: '关闭',
  aboutTabNotice: 'NOTICE 声明',
  aboutTabApache: 'Apache-2.0',
  aboutTabThirdParty: '第三方许可',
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
