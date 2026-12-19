import type { Ketcher } from 'ketcher-core';

export type HostTheme = 'dark' | 'light';
export type HostLang = 'en' | 'zh';
export type EditMode = 'new' | 'edit';
export type MacroExportStyle = 'monomer' | 'chemical';
export type BuildMode = 'web' | 'offline-plugin';

export interface HostHashConfig {
  nonce: string;
  theme: HostTheme;
  lang: HostLang;
}

export interface ReadyMessage {
  type: 'svguest:ketcher:ready';
  nonce: string;
  version: string;
  ketcherVersion: string;
  indigoVersion: string;
  mode: BuildMode;
}

export interface LoadMessage {
  type: 'svguest:ketcher:load';
  nonce: string;
  ket?: string;
  molfile?: string;
  smiles?: string;
  helm?: string;
  fasta?: string;
  editMode?: EditMode;
  theme?: HostTheme;
  lang?: HostLang | 'zh-CN';
}

export interface ExportMessage {
  type: 'svguest:ketcher:export';
  nonce: string;
  macroExportStyle?: MacroExportStyle;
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

export type IncomingRpcMessage = LoadMessage | ExportMessage;
export type OutgoingRpcMessage =
  | ReadyMessage
  | ResultMessage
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
