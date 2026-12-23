import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Editor } from 'ketcher-react';
import type { Ketcher } from 'ketcher-core';
import { createStructServiceProvider } from '__struct-service-provider__';
import { applyAcsDefaultsOnInit, seedInitialAcsSettingsInStorage } from './acsDefaults';
import { applyKetcherLanguage, getHostStrings, normalizeLang } from './i18n-host';
import { LicenseDrawer } from './LicenseDrawer';
import { resolveAndLoadQuery } from './moleculeLookup';
import { loadStructureIntoKetcher } from './structureLoader';
import { renderBatchItems } from './batchRender';
import { EmptyCanvasError, exportStructureFromKetcher } from './svgExport';
import type {
  HostLang,
  HostLaunchConfig,
  HostTheme,
  IncomingRpcMessage,
  LoadMessage,
  MacroExportStyle,
  OutgoingRpcMessage,
  RenderBatchItem,
  RenderBatchMessage,
  SetThemeMessage,
} from './types';

const SVGUEST_HOME_URL = 'https://www.svguest.online';
const HOST_CAPABILITIES = ['render-batch'];

function parseLaunchConfig(): HostLaunchConfig {
  if (typeof window === 'undefined') {
    return { nonce: '', theme: 'dark', lang: 'en', isEmbed: false };
  }

  const searchParams = new URLSearchParams(window.location.search);
  const hashRaw = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(hashRaw);

  const getParam = (key: string): string | null =>
    hashParams.get(key) ?? searchParams.get(key);

  const nonce = (getParam('nonce') || '').trim();
  const rawTheme = (getParam('theme') || '').trim().toLowerCase();
  const theme: HostTheme = rawTheme === 'light' ? 'light' : 'dark';
  const lang = normalizeLang(getParam('lang'));

  const embedParam = (getParam('embed') || '').trim().toLowerCase();
  let isEmbed = false;
  if (embedParam === '1' || embedParam === 'true') {
    isEmbed = true;
  } else if (embedParam === '0' || embedParam === 'false') {
    isEmbed = false;
  } else {
    try {
      isEmbed = window.self !== window.top;
    } catch {
      isEmbed = true;
    }
  }

  return { nonce, theme, lang, isEmbed };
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

function isElementVisible(el: Element): boolean {
  const htmlEl = el as HTMLElement;
  if (htmlEl.offsetParent !== null) return true;
  const rect = htmlEl.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

/**
 * Returns true if any Ketcher child modal/dialog or our About modal is currently open.
 */
function hasOpenInternalDialog(): boolean {
  if (typeof document === 'undefined') return false;
  const selectors = [
    '[role="dialog"]',
    '[aria-modal="true"]',
    '.MuiDialog-root',
    '[class*="Modal-module_modalOverlay"]',
    '[class*="Dialog-module_dialog"]',
    '[class*="InfoModal-module_infoModalOverlay"]',
    '[data-testid$="-modal"]',
  ];
  for (const selector of selectors) {
    const nodes = document.querySelectorAll(selector);
    for (const node of Array.from(nodes)) {
      if (isElementVisible(node)) {
        return true;
      }
    }
  }
  return false;
}

async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', 'true');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  textarea.style.pointerEvents = 'none';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(textarea);
  if (!ok) {
    throw new Error('execCommand copy failed');
  }
}

function downloadSvgFile(svg: string, filename = 'molecule.svg'): void {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type PendingInitTask =
  | { kind: 'load'; payload: LoadMessage }
  | { kind: 'load-query'; query: string }
  | { kind: 'render-batch'; reqId: string; items: RenderBatchItem[] };

// Seed default ACS settings & open-source font stack before Editor mounts
seedInitialAcsSettingsInStorage();

export const App: React.FC = () => {
  const initialConfig = useMemo(() => parseLaunchConfig(), []);
  const isEmbed = initialConfig.isEmbed;

  const [theme, setTheme] = useState<HostTheme>(initialConfig.theme);
  const [lang, setLang] = useState<HostLang>(initialConfig.lang);
  const [queryInput, setQueryInput] = useState<string>('');
  const [isReady, setIsReady] = useState<boolean>(false);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [aboutOpen, setAboutOpen] = useState<boolean>(false);
  const [indigoVersionDisplay, setIndigoVersionDisplay] = useState<string>(
    __SVGUEST_INDIGO_VERSION__,
  );
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; text: string } | null>(
    null,
  );

  const nonceRef = useRef<string>(initialConfig.nonce);
  const ketcherRef = useRef<Ketcher | null>(null);
  const indigoVersionRef = useRef<string>(__SVGUEST_INDIGO_VERSION__);
  const langRef = useRef<HostLang>(initialConfig.lang);
  const pendingInitTasksRef = useRef<PendingInitTask[]>([]);
  const opQueueRef = useRef<Promise<void>>(Promise.resolve());
  const toastTimerRef = useRef<number | null>(null);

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
    }, 3200);
  }, []);

  const structServiceProvider = useMemo(() => createStructServiceProvider(), []);

  // One-way language sync from host (?lang=, hash, load, set-lang) to Ketcher i18n
  useEffect(() => {
    void applyKetcherLanguage(lang);
  }, [lang]);

  // Sync theme attribute on root element
  useEffect(() => {
    document.documentElement.dataset.svkTheme = theme;
  }, [theme]);

  // Listen to location.hash updates for theme/lang/nonce
  useEffect(() => {
    const onHashChange = () => {
      const next = parseLaunchConfig();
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

  const enqueueOp = useCallback((task: () => Promise<void>): Promise<void> => {
    const next = opQueueRef.current.then(task, task);
    opQueueRef.current = next.catch(() => {});
    return next;
  }, []);

  const executeQueryLoad = useCallback(
    (ketcher: Ketcher, rawQuery: string, notifyParentStatus: boolean) =>
      enqueueOp(async () => {
        const query = rawQuery.trim();
        if (!query) {
          const message = getHostStrings(langRef.current).emptyQueryToast;
          if (!isEmbed) {
            showToast(message, 'error');
          }
          if (notifyParentStatus) {
            postToParent({
              type: 'svguest:ketcher:load-status',
              nonce: nonceRef.current,
              status: 'error',
              ok: false,
              query,
              message,
            });
          }
          return;
        }

        if (notifyParentStatus) {
          postToParent({
            type: 'svguest:ketcher:load-status',
            nonce: nonceRef.current,
            status: 'loading',
            ok: true,
            query,
          });
        }

        setIsBusy(true);
        try {
          const result = await resolveAndLoadQuery(ketcher, query);
          if (!isEmbed) {
            const label = result.matchedName
              ? `${getHostStrings(langRef.current).loadedToast} (${result.matchedName})`
              : getHostStrings(langRef.current).loadedToast;
            showToast(label, 'info');
          }
          if (notifyParentStatus) {
            postToParent({
              type: 'svguest:ketcher:load-status',
              nonce: nonceRef.current,
              status: 'loaded',
              ok: true,
              query,
              source: result.source,
              matchedName: result.matchedName,
            });
          }
        } catch (err) {
          const message = normalizeError(err);
          if (!isEmbed) {
            showToast(
              `${getHostStrings(langRef.current).loadFailedPrefix}${message}`,
              'error',
            );
          }
          if (notifyParentStatus) {
            postToParent({
              type: 'svguest:ketcher:load-status',
              nonce: nonceRef.current,
              status: 'error',
              ok: false,
              query,
              message,
            });
          }
          postToParent({
            type: 'svguest:ketcher:error',
            nonce: nonceRef.current,
            message,
          });
        } finally {
          setIsBusy(false);
        }
      }),
    [enqueueOp, isEmbed, showToast],
  );

  const executeLoadPayload = useCallback(
    (ketcher: Ketcher, payload: LoadMessage) =>
      enqueueOp(async () => {
        if (payload.theme === 'dark' || payload.theme === 'light') {
          setTheme(payload.theme);
        }
        if (payload.lang) {
          setLang(normalizeLang(payload.lang));
        }

        if (typeof payload.query === 'string' && payload.query.trim()) {
          const query = payload.query.trim();
          setIsBusy(true);
          try {
            const result = await resolveAndLoadQuery(ketcher, query);
            postToParent({
              type: 'svguest:ketcher:load-status',
              nonce: nonceRef.current,
              status: 'loaded',
              ok: true,
              query,
              source: result.source,
              matchedName: result.matchedName,
            });
          } catch (err) {
            const message = normalizeError(err);
            postToParent({
              type: 'svguest:ketcher:load-status',
              nonce: nonceRef.current,
              status: 'error',
              ok: false,
              query,
              message,
            });
            postToParent({
              type: 'svguest:ketcher:error',
              nonce: nonceRef.current,
              message,
            });
          } finally {
            setIsBusy(false);
          }
          return;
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
          showToast(
            `${getHostStrings(langRef.current).loadFailedPrefix}${message}`,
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
      }),
    [enqueueOp, showToast],
  );

  const handleExportToParent = useCallback(
    (overrideStyle?: MacroExportStyle) =>
      enqueueOp(async () => {
        const ketcher = ketcherRef.current;
        if (!ketcher) return;

        const style: MacroExportStyle = overrideStyle ?? 'monomer';
        setIsBusy(true);
        try {
          const result = await exportStructureFromKetcher(ketcher, {
            isMacroMode: Boolean(window.isPolymerEditorTurnedOn),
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
      }),
    [enqueueOp, showToast],
  );

  const handleStandaloneCopySvg = useCallback(
    () =>
      enqueueOp(async () => {
        const ketcher = ketcherRef.current;
        if (!ketcher) return;
        setIsBusy(true);
        try {
          const result = await exportStructureFromKetcher(ketcher, {
            isMacroMode: Boolean(window.isPolymerEditorTurnedOn),
            macroExportStyle: 'monomer',
          });
          try {
            await copyTextToClipboard(result.svg);
            showToast(getHostStrings(langRef.current).copiedSvgToast, 'info');
          } catch {
            showToast(getHostStrings(langRef.current).copySvgFailedToast, 'error');
          }
        } catch (err) {
          if (err instanceof EmptyCanvasError) {
            showToast(getHostStrings(langRef.current).emptyCanvasToast, 'error');
            return;
          }
          showToast(
            `${getHostStrings(langRef.current).exportFailedPrefix}${normalizeError(err)}`,
            'error',
          );
        } finally {
          setIsBusy(false);
        }
      }),
    [enqueueOp, showToast],
  );

  const handleStandaloneDownloadSvg = useCallback(
    () =>
      enqueueOp(async () => {
        const ketcher = ketcherRef.current;
        if (!ketcher) return;
        setIsBusy(true);
        try {
          const result = await exportStructureFromKetcher(ketcher, {
            isMacroMode: Boolean(window.isPolymerEditorTurnedOn),
            macroExportStyle: 'monomer',
          });
          downloadSvgFile(result.svg, 'molecule.svg');
          showToast(getHostStrings(langRef.current).downloadedSvgToast, 'info');
        } catch (err) {
          if (err instanceof EmptyCanvasError) {
            showToast(getHostStrings(langRef.current).emptyCanvasToast, 'error');
            return;
          }
          showToast(
            `${getHostStrings(langRef.current).exportFailedPrefix}${normalizeError(err)}`,
            'error',
          );
        } finally {
          setIsBusy(false);
        }
      }),
    [enqueueOp, showToast],
  );

  const handleStandaloneQuerySubmit = useCallback(() => {
    const ketcher = ketcherRef.current;
    if (!ketcher) return;
    void executeQueryLoad(ketcher, queryInput, false);
  }, [executeQueryLoad, queryInput]);

  const executeRenderBatch = useCallback(
    (ketcher: Ketcher, reqId: string, items: RenderBatchItem[]) =>
      enqueueOp(async () => {
        const safeItems = Array.isArray(items) ? items : [];
        let results;
        try {
          results = await renderBatchItems(ketcher, safeItems);
        } catch (err) {
          const message = normalizeError(err);
          results = safeItems.map((it) => ({
            key: typeof it?.key === 'string' ? it.key : '',
            ok: false,
            error: message,
          }));
        }
        postToParent({
          type: 'svguest:ketcher:render-batch-result',
          nonce: nonceRef.current,
          reqId,
          results,
        });
      }),
    [enqueueOp],
  );

  // Strict nonce-validated postMessage bridge
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as Partial<IncomingRpcMessage> | null;
      if (!data || typeof data !== 'object' || typeof data.type !== 'string') {
        return;
      }

      const rawType = data.type;
      const isSupportedType =
        rawType.startsWith('svguest:ketcher:') ||
        rawType === 'set-lang' ||
        rawType === 'set-theme' ||
        rawType === 'load-query' ||
        rawType === 'request-export';

      if (!isSupportedType) {
        return;
      }

      const incomingNonce = typeof data.nonce === 'string' ? data.nonce.trim() : '';

      // Support srcdoc initial handshake: if no nonce was provided in URL/hash,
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
            capabilities: HOST_CAPABILITIES,
          });
        }
      }

      // Enforce strict nonce match once bound (or when URL/hash provided a nonce)
      if (!nonceRef.current || incomingNonce !== nonceRef.current) {
        return;
      }

      if (rawType === 'svguest:ketcher:set-lang' || rawType === 'set-lang') {
        const msg = data as { lang?: HostLang | 'zh-CN' };
        if (msg.lang) {
          setLang(normalizeLang(msg.lang));
        }
        return;
      }

      if (rawType === 'svguest:ketcher:set-theme' || rawType === 'set-theme') {
        const msg = data as Partial<SetThemeMessage>;
        if (msg.theme === 'dark' || msg.theme === 'light') {
          setTheme(msg.theme);
        }
        return;
      }

      if (rawType === 'svguest:ketcher:render-batch') {
        const msg = data as Partial<RenderBatchMessage>;
        const reqId = typeof msg.reqId === 'string' ? msg.reqId : '';
        const items = Array.isArray(msg.items) ? msg.items : [];
        if (ketcherRef.current) {
          void executeRenderBatch(ketcherRef.current, reqId, items);
        } else {
          pendingInitTasksRef.current.push({
            kind: 'render-batch',
            reqId,
            items,
          });
        }
        return;
      }

      if (rawType === 'svguest:ketcher:load-query' || rawType === 'load-query') {
        const msg = data as { query?: string };
        const query = typeof msg.query === 'string' ? msg.query : '';
        if (ketcherRef.current) {
          void executeQueryLoad(ketcherRef.current, query, true);
        } else {
          pendingInitTasksRef.current.push({ kind: 'load-query', query });
        }
        return;
      }

      if (rawType === 'svguest:ketcher:load') {
        const msg = data as LoadMessage;
        if (ketcherRef.current) {
          void executeLoadPayload(ketcherRef.current, msg);
        } else {
          pendingInitTasksRef.current.push({ kind: 'load', payload: msg });
        }
        return;
      }

      if (
        rawType === 'svguest:ketcher:export' ||
        rawType === 'svguest:ketcher:request-export' ||
        rawType === 'request-export'
      ) {
        const msg = data as { macroExportStyle?: MacroExportStyle };
        void handleExportToParent(msg.macroExportStyle);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [executeLoadPayload, executeQueryLoad, executeRenderBatch, handleExportToParent]);

  // Embed mode Cmd/Ctrl + Enter shortcut (only when no internal child modal/dialog is open).
  // Deliberately never intercepts Escape so Ketcher's native Escape behavior stays intact.
  useEffect(() => {
    if (!isEmbed) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        if (hasOpenInternalDialog()) {
          return;
        }
        event.preventDefault();
        void handleExportToParent();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleExportToParent, isEmbed]);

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
      setIndigoVersionDisplay(indigoVersion);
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

      const queued = pendingInitTasksRef.current.splice(0);
      for (const task of queued) {
        if (task.kind === 'load') {
          await executeLoadPayload(ketcher, task.payload);
        } else if (task.kind === 'render-batch') {
          await executeRenderBatch(ketcher, task.reqId, task.items);
        } else {
          await executeQueryLoad(ketcher, task.query, true);
        }
      }

      postToParent({
        type: 'svguest:ketcher:ready',
        nonce: nonceRef.current,
        version: __SVGUEST_RELEASE_VERSION__,
        ketcherVersion: __SVGUEST_KETCHER_VERSION__,
        indigoVersion,
        mode: __SVGUEST_BUILD_MODE__,
        capabilities: HOST_CAPABILITIES,
      });
    },
    [executeLoadPayload, executeQueryLoad, executeRenderBatch],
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

  return (
    <div
      className={`svk-shell ${isEmbed ? 'svk-embed' : 'svk-standalone'}`}
      data-testid="svk-shell"
      data-mode={isEmbed ? 'embed' : 'standalone'}
    >
      {!isEmbed && (
        <header className="svk-standalone-bar" data-testid="svk-standalone-bar">
          <div className="svk-bar-left">
            <span className="svk-brand-label" data-testid="standalone-title">
              {strings.standaloneTitle}
            </span>
            <div className="svk-query-group">
              <input
                type="text"
                className="svk-query-input"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleStandaloneQuerySubmit();
                  }
                }}
                placeholder={strings.queryPlaceholder}
                aria-label={strings.queryPlaceholder}
                disabled={!isReady || isBusy}
                data-testid="standalone-query-input"
              />
              <button
                type="button"
                className="svk-ctrl-btn"
                onClick={handleStandaloneQuerySubmit}
                disabled={!isReady || isBusy}
                data-testid="standalone-load-btn"
              >
                {isBusy ? strings.loadingLabel : strings.loadButton}
              </button>
            </div>
          </div>

          <div className="svk-bar-right">
            <button
              type="button"
              className="svk-ctrl-btn"
              onClick={() => void handleStandaloneCopySvg()}
              disabled={!isReady || isBusy}
              data-testid="standalone-copy-svg"
            >
              {strings.copySvgButton}
            </button>
            <button
              type="button"
              className="svk-ctrl-btn"
              onClick={() => void handleStandaloneDownloadSvg()}
              disabled={!isReady || isBusy}
              data-testid="standalone-download-svg"
            >
              {strings.downloadSvgButton}
            </button>
            <a
              href={SVGUEST_HOME_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="svk-ctrl-link svk-ctrl-ghost"
              data-testid="standalone-svguest-link"
            >
              {strings.svguestLinkLabel}
            </a>
            <button
              type="button"
              className="svk-ctrl-btn svk-ctrl-ghost"
              onClick={() => setAboutOpen(true)}
              data-testid="standalone-about-btn"
            >
              {strings.aboutButton}
            </button>
          </div>
        </header>
      )}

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

      {!isEmbed && (
        <LicenseDrawer
          open={aboutOpen}
          onClose={() => setAboutOpen(false)}
          strings={strings}
          indigoVersion={indigoVersionDisplay}
        />
      )}
    </div>
  );
};
