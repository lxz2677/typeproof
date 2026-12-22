import { useEffect, useMemo, useRef, useState } from 'react';
import { COPY, detectBrowserLocale, formatKeyLogEntry } from '../../src/core/i18n';
import { formatReceiptDate } from '../../src/core/stats';
import {
  clearHistory,
  deleteHistoryRecord,
  loadHistory,
  loadPreferences,
  savePreferences,
} from '../../src/core/storage';
import type {
  CardStyle,
  EcgTheme,
  GetLiveDraftResponse,
  Locale,
  ProofRecord,
} from '../../src/core/types';
import { renderProofCardToCanvas } from '../../src/render/card-canvas';
import { copyCanvasAsPng, downloadCanvasAsPng } from '../../src/render/export';

async function requestTabDraft(
  tabId: number,
): Promise<{ reachable: boolean; draft: ProofRecord | null }> {
  try {
    const response = (await browser.tabs.sendMessage(tabId, {
      type: 'typeproof:get-live-draft',
    })) as GetLiveDraftResponse | undefined;
    return { reachable: true, draft: response?.draft ?? null };
  } catch {
    return { reachable: false, draft: null };
  }
}

async function fetchActiveLiveDraft(): Promise<ProofRecord | null> {
  if (typeof browser === 'undefined' || !browser.tabs?.query) return null;

  try {
    const activeTabs = await browser.tabs.query({ active: true, currentWindow: true });
    const activeTabId = activeTabs[0]?.id;
    if (typeof activeTabId === 'number') {
      const activeResult = await requestTabDraft(activeTabId);
      // If the active tab is a supported X page, trust its live state directly (even when empty)
      // so a stale draft in another background X tab never hijacks the current tab.
      if (activeResult.reachable) {
        return activeResult.draft;
      }
    }

    // Fallback: check other tabs in current window when active tab is not a supported site
    const windowTabs = await browser.tabs.query({ currentWindow: true });
    const otherIds = windowTabs
      .map((tab) => tab.id)
      .filter((id): id is number => typeof id === 'number' && id !== activeTabId);

    if (otherIds.length === 0) return null;

    const settled = await Promise.all(otherIds.map((id) => requestTabDraft(id)));
    const drafts = settled
      .map((res) => res.draft)
      .filter((d): d is ProofRecord => d !== null);
    if (drafts.length === 0) return null;

    drafts.sort((a, b) => b.updatedAt - a.updatedAt);
    return drafts[0] ?? null;
  } catch {
    return null;
  }
}

export default function App() {
  const [locale, setLocale] = useState<Locale>(() => detectBrowserLocale());
  const [style, setStyle] = useState<CardStyle>('receipt');
  const [ecgTheme, setEcgTheme] = useState<EcgTheme>('dark');

  const [liveDraft, setLiveDraft] = useState<ProofRecord | null>(null);
  const [history, setHistory] = useState<ProofRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const [downloadState, setDownloadState] = useState<'idle' | 'error'>('idle');
  const [loading, setLoading] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const downloadTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (downloadTimerRef.current !== null) window.clearTimeout(downloadTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function hydrate() {
      const [prefs, draft, savedHistory] = await Promise.all([
        loadPreferences(),
        fetchActiveLiveDraft(),
        loadHistory(),
      ]);

      if (!active) return;

      setLocale(prefs.lang ?? detectBrowserLocale());
      setStyle(prefs.style);
      setEcgTheme(prefs.ecgTheme);
      setLiveDraft(draft);
      setHistory(savedHistory);

      // Pin & auto-select live draft if present; otherwise latest history entry
      const latestHistory = savedHistory[0];
      if (draft) {
        setSelectedId(draft.id);
      } else if (latestHistory) {
        setSelectedId(latestHistory.id);
      } else {
        setSelectedId(null);
      }
      setLoading(false);
    }

    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  const allRecords = useMemo(() => {
    return liveDraft ? [liveDraft, ...history] : history;
  }, [liveDraft, history]);

  const selectedRecord = useMemo(() => {
    if (allRecords.length === 0) return null;
    if (selectedId) {
      const found = allRecords.find((r) => r.id === selectedId);
      if (found) return found;
    }
    return allRecords[0];
  }, [allRecords, selectedId]);

  useEffect(() => {
    if (!selectedRecord || !canvasRef.current) return;
    renderProofCardToCanvas(canvasRef.current, selectedRecord, {
      style,
      locale,
      ecgTheme,
      scale: 3,
    });
  }, [selectedRecord, style, locale, ecgTheme]);

  const t = COPY[locale];

  const handleLocaleChange = (next: Locale) => {
    setLocale(next);
    void savePreferences({ lang: next });
  };

  const handleStyleChange = (next: CardStyle) => {
    setStyle(next);
    void savePreferences({ style: next });
  };

  const handleEcgThemeChange = (next: EcgTheme) => {
    setEcgTheme(next);
    void savePreferences({ ecgTheme: next });
  };

  const handleCopy = async () => {
    if (!canvasRef.current) return;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    try {
      await copyCanvasAsPng(canvasRef.current);
      setCopyState('copied');
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopyState('idle');
      }, 2000);
    } catch {
      setCopyState('error');
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopyState('idle');
      }, 2500);
    }
  };

  const handleDownload = async () => {
    if (!canvasRef.current || !selectedRecord) return;
    if (downloadTimerRef.current !== null) {
      window.clearTimeout(downloadTimerRef.current);
      downloadTimerRef.current = null;
    }
    try {
      await downloadCanvasAsPng(canvasRef.current, selectedRecord, style);
      setDownloadState('idle');
    } catch {
      setDownloadState('error');
      downloadTimerRef.current = window.setTimeout(() => {
        downloadTimerRef.current = null;
        setDownloadState('idle');
      }, 2500);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    const next = await deleteHistoryRecord(id);
    setHistory(next);
    if (selectedId === id) {
      if (liveDraft) {
        setSelectedId(liveDraft.id);
      } else {
        setSelectedId(next[0]?.id ?? null);
      }
    }
  };

  const handleClearAll = async () => {
    if (!confirmingClear) {
      setConfirmingClear(true);
      return;
    }
    await clearHistory();
    setHistory([]);
    setConfirmingClear(false);
    setSelectedId(liveDraft ? liveDraft.id : null);
    if (!liveDraft) {
      setHistoryOpen(false);
    }
  };

  return (
    <div className="tp-app">
      <header className="tp-header">
        <div className="tp-brand">
          <img className="tp-brand-icon" src="/icon/32.png" alt="" />
          <span>Typeproof</span>
        </div>

        <div className="tp-seg" role="tablist" aria-label="Language">
          <button
            type="button"
            className={`tp-seg-btn ${locale === 'zh' ? 'active' : ''}`}
            onClick={() => handleLocaleChange('zh')}
          >
            中文
          </button>
          <button
            type="button"
            className={`tp-seg-btn ${locale === 'en' ? 'active' : ''}`}
            onClick={() => handleLocaleChange('en')}
          >
            EN
          </button>
        </div>
      </header>

      {!loading && selectedRecord ? (
        <>
          <div className="tp-record-bar">
            <button
              type="button"
              className="tp-record-trigger"
              onClick={() => {
                setHistoryOpen((prev) => !prev);
                setConfirmingClear(false);
              }}
            >
              <span className="tp-record-current">
                <span className={`tp-record-tag ${selectedRecord.isLive ? 'live' : ''}`}>
                  {selectedRecord.isLive ? t.liveBadge : selectedRecord.shortId}
                </span>
                <span className="tp-record-snippet">
                  {selectedRecord.text.replace(/\s+/g, ' ').trim()}
                </span>
              </span>
              <span className="tp-history-toggle">
                {t.historyToggle(history.length)} {historyOpen ? '▴' : '▾'}
              </span>
            </button>

            {historyOpen && (
              <div className="tp-history-panel">
                <div className="tp-history-list">
                  {allRecords.map((item) => {
                    const isSelected = item.id === selectedRecord.id;
                    return (
                      <div
                        key={item.id}
                        className={`tp-history-item ${isSelected ? 'selected' : ''}`}
                        onClick={() => {
                          setSelectedId(item.id);
                          setHistoryOpen(false);
                          setConfirmingClear(false);
                        }}
                      >
                        <div className="tp-history-main">
                          <div className="tp-history-top">
                            <span className={item.isLive ? 'tp-history-live' : undefined}>
                              {item.isLive ? t.liveBadge : item.shortId}
                            </span>
                            <span>·</span>
                            <span>{formatReceiptDate(item.updatedAt)}</span>
                            <span>·</span>
                            <span>{t.charsFinal(item.finalChars)}</span>
                          </div>
                          <div className="tp-history-text">
                            {item.text.replace(/\s+/g, ' ').trim()}
                          </div>
                        </div>

                        {!item.isLive && (
                          <button
                            type="button"
                            className="tp-del-btn"
                            title={t.deleteItem}
                            aria-label={t.deleteItem}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteRecord(item.id);
                            }}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {history.length > 0 && (
                  <div className="tp-history-foot">
                    <button
                      type="button"
                      className={`tp-clear-btn ${confirmingClear ? 'confirm' : ''}`}
                      onClick={() => void handleClearAll()}
                    >
                      {confirmingClear ? t.confirmClear : t.clearHistory}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="tp-controls">
            <div className="tp-seg" role="tablist" aria-label="Card style">
              <button
                type="button"
                className={`tp-seg-btn ${style === 'receipt' ? 'active' : ''}`}
                onClick={() => handleStyleChange('receipt')}
              >
                {t.styleReceipt}
              </button>
              <button
                type="button"
                className={`tp-seg-btn ${style === 'ecg' ? 'active' : ''}`}
                onClick={() => handleStyleChange('ecg')}
              >
                {t.styleEcg}
              </button>
            </div>

            {style === 'ecg' && (
              <div className="tp-seg" role="tablist" aria-label="ECG theme">
                <button
                  type="button"
                  className={`tp-seg-btn ${ecgTheme === 'dark' ? 'active' : ''}`}
                  onClick={() => handleEcgThemeChange('dark')}
                >
                  {t.themeDark}
                </button>
                <button
                  type="button"
                  className={`tp-seg-btn ${ecgTheme === 'light' ? 'active' : ''}`}
                  onClick={() => handleEcgThemeChange('light')}
                >
                  {t.themeLight}
                </button>
              </div>
            )}
          </div>

          <div className="tp-preview-wrap">
            <canvas ref={canvasRef} className="tp-canvas" />
          </div>

          <div className="tp-actions">
            <button
              type="button"
              className={`tp-btn tp-btn-primary ${copyState === 'copied' ? 'done' : ''}`}
              onClick={() => void handleCopy()}
            >
              {copyState === 'copied'
                ? t.copiedToast
                : copyState === 'error'
                  ? t.copyFailed
                  : t.copyPng}
            </button>
            <button
              type="button"
              className="tp-btn tp-btn-secondary"
              onClick={() => void handleDownload()}
            >
              {downloadState === 'error' ? t.downloadFailed : t.downloadPng}
            </button>
          </div>

          <details className="tp-inspector">
            <summary>
              <span>{t.insTitle}</span>
              <span className="tp-ins-chevron" aria-hidden="true" />
            </summary>
            <div className="tp-ins-body">
              {selectedRecord.log.length === 0 ? (
                <div className="tp-ins-empty">{t.insEmpty}</div>
              ) : (
                <div className="tp-key-stream">
                  {selectedRecord.log.map((entry, idx) => {
                    const fmt = formatKeyLogEntry(entry, locale);
                    return (
                      <span key={idx} className={`tp-kcap ${fmt.tone}`}>
                        {fmt.text}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </details>
        </>
      ) : !loading ? (
        <div className="tp-empty">
          <div className="tp-empty-title">{t.emptyTitle}</div>
          <div className="tp-empty-desc">{t.emptyDesc}</div>
        </div>
      ) : null}
    </div>
  );
}
