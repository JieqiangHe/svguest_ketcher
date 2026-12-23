import type { Ketcher } from 'ketcher-core';

export type HostTheme = 'dark' | 'light';
export type HostLang = 'en' | 'zh';
export type EditMode = 'new' | 'edit';
export type MacroExportStyle = 'monomer' | 'chemical';
export type BuildMode = 'web' | 'offline-plugin';
export type QueryLoadSource = 'builtin' | 'indigo' | 'pubchem';

export interface HostLaunchConfig {
  nonce: string;
  theme: HostTheme;
  lang: HostLang;
  isEmbed: boolean;
}

export interface ReadyMessage {
  type: 'svguest:ketcher:ready';
  nonce: string;
  version: string;
  ketcherVersion: string;
  indigoVersion: string;
  mode: BuildMode;
  capabilities?: string[];
}

export interface LoadMessage {
  type: 'svguest:ketcher:load';
  nonce: string;
  ket?: string;
  molfile?: string;
  smiles?: string;
  helm?: string;
  fasta?: string;
  query?: string;
  editMode?: EditMode;
  theme?: HostTheme;
  lang?: HostLang | 'zh-CN';
}

export interface LoadQueryMessage {
  type: 'svguest:ketcher:load-query' | 'load-query';
  nonce: string;
  query: string;
}

export interface SetLangMessage {
  type: 'svguest:ketcher:set-lang' | 'set-lang';
  nonce: string;
  lang: HostLang | 'zh-CN';
}

export interface SetThemeMessage {
  type: 'svguest:ketcher:set-theme' | 'set-theme';
  nonce: string;
  theme: HostTheme;
}

export interface ExportMessage {
  type: 'svguest:ketcher:export' | 'svguest:ketcher:request-export' | 'request-export';
  nonce: string;
  macroExportStyle?: MacroExportStyle;
}

export interface RenderBatchItem {
  key: string;
  smiles?: string;
  query?: string;
  ket?: string;
  molfile?: string;
  fasta?: string;
  idt?: string;
  helm?: string;
  macroExportStyle?: MacroExportStyle;
}

export interface RenderBatchMessage {
  type: 'svguest:ketcher:render-batch';
  nonce: string;
  reqId: string;
  items: RenderBatchItem[];
}

export interface RenderBatchItemResult {
  key: string;
  ok: boolean;
  svg?: string;
  ket?: string;
  smiles?: string;
  molfile?: string;
  isMacro?: boolean;
  source?: QueryLoadSource | 'direct';
  matchedName?: string;
  error?: string;
}

export interface RenderBatchResultMessage {
  type: 'svguest:ketcher:render-batch-result';
  nonce: string;
  reqId: string;
  results: RenderBatchItemResult[];
}

export interface LoadStatusMessage {
  type: 'svguest:ketcher:load-status';
  nonce: string;
  status: 'loading' | 'loaded' | 'error';
  ok: boolean;
  query: string;
  source?: QueryLoadSource;
  matchedName?: string;
  message?: string;
}

export interface ResultMessage {
  type: 'svguest:ketcher:result';
  nonce: string;
  svg: string;
  ket: string;
  smiles: string;
  molfile: string;
  isMacro: boolean;
}

export interface CancelMessage {
  type: 'svguest:ketcher:cancel';
  nonce: string;
}

export interface ErrorMessage {
  type: 'svguest:ketcher:error';
  nonce: string;
  message: string;
}

export type IncomingRpcMessage =
  | LoadMessage
  | LoadQueryMessage
  | SetLangMessage
  | SetThemeMessage
  | ExportMessage
  | RenderBatchMessage;

export type OutgoingRpcMessage =
  | ReadyMessage
  | LoadStatusMessage
  | ResultMessage
  | RenderBatchResultMessage
  | CancelMessage
  | ErrorMessage;

declare global {
  const __SVGUEST_BUILD_MODE__: BuildMode;
  const __SVGUEST_RELEASE_VERSION__: string;
  const __SVGUEST_KETCHER_VERSION__: string;
  const __SVGUEST_INDIGO_VERSION__: string;

  interface Window {
    ketcher?: Ketcher;
    Miew?: unknown;
    isPolymerEditorTurnedOn?: boolean;
  }
}
