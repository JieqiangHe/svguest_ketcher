import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Editor } from 'ketcher-react';
import type { Ketcher } from 'ketcher-core';
import { createStructServiceProvider } from '__struct-service-provider__';
import { applyAcsDefaultsOnInit, seedInitialAcsSettingsInStorage } from './acsDefaults';
import {
  applyKetcherLanguage,
  getHostStrings,
  normalizeLang,
  subscribeKetcherLanguage,
} from './i18n-host';
import { LicenseDrawer } from './LicenseDrawer';
import { loadStructureIntoKetcher } from './structureLoader';
import { EmptyCanvasError, exportStructureFromKetcher } from './svgExport';
import type {
  EditMode,
  HostHashConfig,
  HostLang,
  HostTheme,
  IncomingRpcMessage,
  LoadMessage,
  MacroExportStyle,
  OutgoingRpcMessage,
} from './types';

function parseHashConfig(hash: string): HostHashConfig {
  const cleaned = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(cleaned);
  const nonce = (params.get('nonce') || '').trim();
  const rawTheme = (params.get('theme') || '').trim().toLowerCase();
  const theme: HostTheme = rawTheme === 'light' ? 'light' : 'dark';
  const lang = normalizeLang(params.get('lang'));
  return { nonce, theme, lang };
}

function postToParent(msg: OutgoingRpcMessage): void {
  if (typeof window === 'undefined' || !window.parent || window.parent === window) {
    return;
  }
  window.parent.postMessage(msg, '*');
}

function normalizeError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

// Seed default ACS settings & open-source font stack before Editor mounts
seedInitialAcsSettingsInStorage();

export const App: React.FC = () => {
  const initialConfig = useMemo(
    () => parseHashConfig(typeof window !== 'undefined' ? window.location.hash : ''),
    [],
  );

  const [theme, setTheme] = useState<HostTheme>(initialConfig.theme);
  const [lang, setLang] = useState<HostLang>(initialConfig.lang);
  const [editMode, setEditMode] = useState<EditMode>('new');
  const [isMacroMode, setIsMacroMode] = useState<boolean>(false);
  const [macroExportStyle, setMacroExportStyle] =
    useState<MacroExportStyle>('monomer');
  const [quickInput, setQuickInput] = useState<string>('');
  const [isReady, setIsReady] = useState<boolean>(false);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [licenseOpen, setLicenseOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; text: string } | null>(
    null,
  );

  const nonceRef = useRef<string>(initialConfig.nonce);
  const ketcherRef = useRef<Ketcher | null>(null);
  const indigoVersionRef = useRef<string>(__SVGUEST_INDIGO_VERSION__);
  const isMacroRef = useRef<boolean>(false);
  const macroStyleRef = useRef<MacroExportStyle>('monomer');
  const langRef = useRef<HostLang>(initialConfig.lang);
  const pendingLoadRef = useRef<LoadMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  isMacroRef.current = isMacroMode;
  macroStyleRef.current = macroExportStyle;
  langRef.current = lang;

  const strings = useMemo(() => getHostStrings(lang), [lang]);

  const showToast = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setToast({ kind, text });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3600);
  }, []);

  const structServiceProvider = useMemo(() => createStructServiceProvider(), []);

  // Apply initial language & sync if user changes language inside Ketcher Settings
  useEffect(() => {
    void applyKetcherLanguage(lang);
  }, [lang]);

  useEffect(() => {
    return subscribeKetcherLanguage((nextLang) => {
      setLang((prev) => (prev === nextLang ? prev : nextLang));
    });
  }, []);

  // Sync theme attribute on root element
  useEffect(() => {
    document.documentElement.dataset.svkTheme = theme;
  }, [theme]);

  // Listen to location.hash updates for theme/lang/nonce
  useEffect(() => {
    const onHashChange = () => {
      const next = parseHashConfig(window.location.hash);
      if (next.nonce && !nonceRef.current) {
        nonceRef.current = next.nonce;
      }
      if (window.location.hash.includes('theme=')) {
        setTheme(next.theme);
      }
      if (window.location.hash.includes('lang=')) {
        setLang(next.lang);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Intercept `window.isPolymerEditorTurnedOn` so host bar reacts immediately
  // when toggling between Small Molecules and Macromolecules mode.
  useEffect(() => {
    let currentValue = Boolean(window.isPolymerEditorTurnedOn);
    setIsMacroMode(currentValue);

    const existingDesc = Object.getOwnPropertyDescriptor(
      window,
      'isPolymerEditorTurnedOn',
    );
    if (existingDesc && !existingDesc.configurable) {
      return;
    }

    Object.defineProperty(window, 'isPolymerEditorTurnedOn', {
      configurable: true,
      enumerable: true,
      get() {
        return currentValue;
      },
      set(val: unknown) {
        const boolVal = Boolean(val);
        currentValue = boolVal;
        setIsMacroMode(boolVal);
      },
    });

    return () => {
      try {
        delete (window as unknown as Record<string, unknown>).isPolymerEditorTurnedOn;
        window.isPolymerEditorTurnedOn = currentValue;
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const executeLoadPayload = useCallback(
    async (ketcher: Ketcher, payload: LoadMessage) => {
      if (payload.editMode === 'edit' || payload.editMode === 'new') {
        setEditMode(payload.editMode);
      }
      if (payload.theme === 'dark' || payload.theme === 'light') {
        setTheme(payload.theme);
      }
      if (payload.lang) {
        setLang(normalizeLang(payload.lang));
      }

      const content =
        payload.ket ??
        payload.molfile ??
        payload.smiles ??
        payload.helm ??
        payload.fasta ??
        '';

      setIsBusy(true);
      try {
        await loadStructureIntoKetcher(ketcher, content);
      } catch (err) {
        const message = normalizeError(err);
        showToast(`${getHostStrings(langRef.current).loadFailedPrefix}${message}`, 'error');
        postToParent({
          type: 'svguest:ketcher:error',
          nonce: nonceRef.current,
          message,
        });
      } finally {
        setIsBusy(false);
      }
    },
    [showToast],
  );

  const handleExport = useCallback(
    async (overrideStyle?: MacroExportStyle) => {
      const ketcher = ketcherRef.current;
      if (!ketcher) return;

      const style = overrideStyle ?? macroStyleRef.current;
      setIsBusy(true);
      try {
        const result = await exportStructureFromKetcher(ketcher, {
          isMacroMode: isMacroRef.current,
          macroExportStyle: style,
        });

        postToParent({
          type: 'svguest:ketcher:result',
          nonce: nonceRef.current,
          svg: result.svg,
          ket: result.ket,
          smiles: result.smiles,
          molfile: result.molfile,
          isMacro: result.isMacro,
        });
      } catch (err) {
        if (err instanceof EmptyCanvasError) {
          showToast(getHostStrings(langRef.current).emptyCanvasToast, 'error');
          return;
        }
        const message = normalizeError(err);
        showToast(
          `${getHostStrings(langRef.current).exportFailedPrefix}${message}`,
          'error',
        );
        postToParent({
          type: 'svguest:ketcher:error',
          nonce: nonceRef.current,
          message,
        });
      } finally {
        setIsBusy(false);
      }
    },
    [showToast],
  );

  const handleCancel = useCallback(() => {
    postToParent({
      type: 'svguest:ketcher:cancel',
      nonce: nonceRef.current,
    });
  }, []);

  const handleQuickLoad = useCallback(async () => {
    const ketcher = ketcherRef.current;
    if (!ketcher) return;
    const raw = quickInput.trim();
    if (!raw) {
      showToast(strings.emptyPasteToast, 'error');
      return;
    }

    setIsBusy(true);
    try {
      await loadStructureIntoKetcher(ketcher, raw);
      showToast(strings.loadedToast, 'info');
    } catch (err) {
      const message = normalizeError(err);
      showToast(`${strings.loadFailedPrefix}${message}`, 'error');
      postToParent({
        type: 'svguest:ketcher:error',
        nonce: nonceRef.current,
        message,
      });
    } finally {
      setIsBusy(false);
    }
  }, [quickInput, showToast, strings]);

  // Strict nonce-validated postMessage bridge
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as Partial<IncomingRpcMessage> | null;
      if (!data || typeof data !== 'object' || typeof data.type !== 'string') {
        return;
      }
      if (!data.type.startsWith('svguest:ketcher:')) {
        return;
      }

      const incomingNonce = typeof data.nonce === 'string' ? data.nonce.trim() : '';

      // Support srcdoc initial handshake: if no nonce was provided in location.hash,
      // bind the first incoming non-empty nonce from parent.
      if (!nonceRef.current && incomingNonce) {
        nonceRef.current = incomingNonce;
        if (ketcherRef.current) {
          postToParent({
            type: 'svguest:ketcher:ready',
            nonce: nonceRef.current,
            version: __SVGUEST_RELEASE_VERSION__,
            ketcherVersion: __SVGUEST_KETCHER_VERSION__,
            indigoVersion: indigoVersionRef.current,
            mode: __SVGUEST_BUILD_MODE__,
          });
        }
      }

      // Enforce strict nonce match once bound (or when hash provided a nonce)
      if (!nonceRef.current || incomingNonce !== nonceRef.current) {
        return;
      }

      if (data.type === 'svguest:ketcher:load') {
        const msg = data as LoadMessage;
        if (ketcherRef.current) {
          void executeLoadPayload(ketcherRef.current, msg);
        } else {
          pendingLoadRef.current = msg;
        }
      } else if (data.type === 'svguest:ketcher:export') {
        void handleExport(data.macroExportStyle);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [executeLoadPayload, handleExport]);

  // Global Ctrl/Cmd + Enter shortcut for Insert / Update
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        void handleExport();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleExport]);

  const handleKetcherInit = useCallback(
    async (ketcher: Ketcher) => {
      ketcherRef.current = ketcher;
      window.ketcher = ketcher;

      await applyAcsDefaultsOnInit(ketcher);
      await applyKetcherLanguage(langRef.current);

      let indigoVersion = __SVGUEST_INDIGO_VERSION__;
      try {
        const info = await ketcher.structService.info();
        if (info?.indigoVersion) {
          indigoVersion = info.indigoVersion;
        }
      } catch {
        // Fallback to pinned version constant
      }
      indigoVersionRef.current = indigoVersion;
      setIsReady(true);

      // Expose `window.Miew` without blocking initial startup (stays in lazy chunk in web build)
      void import('miew')
        .then((mod) => {
          const MiewCtor = (mod as { default?: unknown }).default ?? mod;
          if (typeof window !== 'undefined' && !window.Miew) {
            window.Miew = MiewCtor;
          }
        })
        .catch(() => {
          // Will still be exposed via miew-react-bridge when 3D Viewer opens
        });

      if (pendingLoadRef.current) {
        const queued = pendingLoadRef.current;
        pendingLoadRef.current = null;
        await executeLoadPayload(ketcher, queued);
      }

      postToParent({
        type: 'svguest:ketcher:ready',
        nonce: nonceRef.current,
        version: __SVGUEST_RELEASE_VERSION__,
        ketcherVersion: __SVGUEST_KETCHER_VERSION__,
        indigoVersion,
        mode: __SVGUEST_BUILD_MODE__,
      });
    },
    [executeLoadPayload],
  );

  const handleEditorError = useCallback(
    (message: string) => {
      showToast(message, 'error');
      postToParent({
        type: 'svguest:ketcher:error',
        nonce: nonceRef.current,
        message,
      });
    },
    [showToast],
  );

  const toggleLang = useCallback(() => {
    setLang((prev) => (prev === 'zh' ? 'en' : 'zh'));
  }, []);

  return (
    <div className={`svk-shell svk-theme-${theme}`} data-testid="svk-shell">
      <header className="svk-host-bar" data-testid="svk-host-bar">
        <div className="svk-bar-left">
          <div className="svk-paste-group">
            <input
              type="text"
              className="svk-paste-input"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleQuickLoad();
                }
              }}
              placeholder={strings.pastePlaceholder}
              aria-label={strings.pastePlaceholder}
              disabled={!isReady || isBusy}
              data-testid="quick-paste-input"
            />
            <button
              type="button"
              className="svk-btn svk-btn-secondary"
              onClick={() => void handleQuickLoad()}
              disabled={!isReady || isBusy}
              data-testid="quick-paste-load"
            >
              {isBusy ? strings.loadingLabel : strings.loadButton}
            </button>
          </div>

          {isMacroMode && (
            <div
              className="svk-macro-style-group"
              role="group"
              aria-label={strings.macroExportLabel}
              data-testid="macro-export-style-selector"
            >
              <span className="svk-macro-label">{strings.macroExportLabel}</span>
              <button
                type="button"
                className={`svk-seg-btn ${macroExportStyle === 'monomer' ? 'is-active' : ''}`}
                onClick={() => setMacroExportStyle('monomer')}
                data-testid="macro-style-monomer"
              >
                {strings.macroMonomerSvg}
              </button>
              <button
                type="button"
                className={`svk-seg-btn ${macroExportStyle === 'chemical' ? 'is-active' : ''}`}
                onClick={() => setMacroExportStyle('chemical')}
                data-testid="macro-style-chemical"
              >
                {strings.macroChemicalSvg}
              </button>
            </div>
          )}
        </div>

        <div className="svk-bar-right">
          <button
            type="button"
            className="svk-btn svk-btn-ghost svk-btn-lang"
            onClick={toggleLang}
            title={strings.langToggleTitle}
            data-testid="host-lang-toggle"
          >
            {strings.langToggleLabel}
          </button>

          <button
            type="button"
            className="svk-btn svk-btn-ghost"
            onClick={() => setLicenseOpen(true)}
            data-testid="host-licenses-btn"
          >
            {strings.licensesButton}
          </button>

          <button
            type="button"
            className="svk-btn svk-btn-secondary"
            onClick={handleCancel}
            data-testid="host-cancel-btn"
          >
            {strings.cancelButton}
          </button>

          <button
            type="button"
            className="svk-btn svk-btn-primary"
            onClick={() => void handleExport()}
            disabled={!isReady || isBusy}
            title={strings.shortcutHint}
            data-testid="host-submit-btn"
          >
            {isBusy
              ? strings.exportingLabel
              : editMode === 'edit'
                ? strings.updateButton
                : strings.insertButton}
          </button>
        </div>
      </header>

      <main className="svk-editor-stage" data-testid="svk-editor-stage">
        <Editor
          staticResourcesUrl="./"
          structServiceProvider={structServiceProvider}
          errorHandler={handleEditorError}
          onInit={handleKetcherInit}
        />
      </main>

      {toast && (
        <div
          className={`svk-toast svk-toast-${toast.kind}`}
          role="status"
          aria-live="polite"
          data-testid="svk-toast"
        >
          {toast.text}
        </div>
      )}

      <LicenseDrawer
        open={licenseOpen}
        onClose={() => setLicenseOpen(false)}
        strings={strings}
      />
    </div>
  );
};
