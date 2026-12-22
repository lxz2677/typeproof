import { matchSiteAdapter } from '../src/adapters/registry';
import { SessionRecorder } from '../src/core/session';
import { saveArchivedRecord } from '../src/core/storage';
import type { GetLiveDraftResponse, RuntimeMessage } from '../src/core/types';

export default defineContentScript({
  matches: ['https://x.com/*', 'https://twitter.com/*'],
  runAt: 'document_idle',

  main(ctx) {
    const adapter = matchSiteAdapter(window.location.href);
    if (!adapter) return;

    let isObserving = false;
    let mutationScheduled = false;

    const recorder = new SessionRecorder<HTMLElement>({
      siteId: adapter.id,
      siteLabel: adapter.siteLabel,
      onArchive(record) {
        void saveArchivedRecord(record).catch(() => {
          // Ignore storage write failures if extension context was invalidated
        });
      },
    });

    // On-demand childList observer: only active while at least one editor session is tracked.
    // Text edits are handled via input events; childList catches modal unmount and Draft.js resets.
    const observer = new MutationObserver(() => {
      if (mutationScheduled) return;
      mutationScheduled = true;
      queueMicrotask(() => {
        mutationScheduled = false;
        recorder.pruneDisconnected((ed) => ed.isConnected);
        for (const editor of recorder.getTrackedEditors()) {
          if (editor.isConnected) {
            recorder.syncText(editor, adapter.readPlainText(editor));
          }
        }
        syncObserverState();
      });
    });

    const syncObserverState = () => {
      const shouldObserve = recorder.hasTrackedEditors();
      if (shouldObserve && !isObserving && document.body) {
        observer.observe(document.body, {
          childList: true,
          subtree: true,
        });
        isObserving = true;
      } else if (!shouldObserve && isObserving) {
        observer.disconnect();
        isObserving = false;
      }
    };

    const syncEditorTextDeferred = (editor: HTMLElement) => {
      queueMicrotask(() => {
        if (!editor.isConnected) {
          recorder.handleEditorDisconnected(editor);
        } else {
          recorder.syncText(editor, adapter.readPlainText(editor));
        }
        syncObserverState();
      });
    };

    const syncTrackedEditor = (editor: HTMLElement) => {
      if (recorder.hasSession(editor) && editor.isConnected) {
        recorder.syncText(editor, adapter.readPlainText(editor));
      }
    };

    const handleBeforeInput = (event: InputEvent) => {
      const inputType = event.inputType || '';
      const editor = adapter.resolveEditor(event.target);
      if (!editor) return;

      if (inputType.startsWith('delete') || inputType === 'historyUndo') {
        recorder.recordManualDelete(editor);
        return;
      }

      if (inputType === 'insertText' && event.data) {
        syncTrackedEditor(editor);
        recorder.recordDirectTextInsert(editor, event.data);
        syncObserverState();
        syncEditorTextDeferred(editor);
      }
    };

    const handleKeydown = (event: KeyboardEvent) => {
      const editor = adapter.resolveEditor(event.target);
      if (!editor) return;

      const isDelete = event.key === 'Backspace' || event.key === 'Delete';
      const isUndo = (event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'z';
      if (!isDelete && !isUndo) {
        syncTrackedEditor(editor);
      }

      recorder.recordKeydown(editor, {
        key: event.key,
        code: event.code,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        isComposing: event.isComposing,
      });
      syncObserverState();
      syncEditorTextDeferred(editor);
    };

    const handleCompositionStart = (event: CompositionEvent) => {
      const editor = adapter.resolveEditor(event.target);
      if (!editor) return;
      syncTrackedEditor(editor);
      recorder.recordCompositionStart(editor);
      syncObserverState();
    };

    const handleCompositionEnd = (event: CompositionEvent) => {
      const editor = adapter.resolveEditor(event.target);
      if (!editor) return;
      recorder.recordCompositionEnd(editor, event.data ?? '');
      syncObserverState();
      syncEditorTextDeferred(editor);
    };

    const handlePaste = (event: ClipboardEvent) => {
      const editor = adapter.resolveEditor(event.target);
      if (!editor) return;
      syncTrackedEditor(editor);
      const cd = event.clipboardData;
      const files = cd?.files ? Array.from(cd.files) : [];
      const items = cd?.items ? Array.from(cd.items) : [];
      const hasImage =
        files.some((file) => file.type.startsWith('image/')) ||
        items.some((item) => item.kind === 'file' || item.type.startsWith('image/'));
      const text = cd?.getData('text/plain') ?? '';

      recorder.recordPaste(editor, {
        text,
        hasFiles: files.length > 0,
        hasImage,
      });
      syncObserverState();
      setTimeout(() => {
        if (editor.isConnected) {
          recorder.syncText(editor, adapter.readPlainText(editor));
        }
        syncObserverState();
      }, 0);
    };

    const handleCut = (event: ClipboardEvent) => {
      const editor = adapter.resolveEditor(event.target);
      if (!editor) return;
      recorder.recordManualDelete(editor);
      syncEditorTextDeferred(editor);
    };

    const handleInput = (event: Event) => {
      const editor = adapter.resolveEditor(event.target);
      if (!editor) return;
      recorder.syncText(editor, adapter.readPlainText(editor));
      syncObserverState();
    };

    const handleFocusIn = (event: FocusEvent) => {
      const editor = adapter.resolveEditor(event.target);
      if (!editor) return;
      syncTrackedEditor(editor);
      syncObserverState();
    };

    document.addEventListener('beforeinput', handleBeforeInput, true);
    document.addEventListener('keydown', handleKeydown, true);
    document.addEventListener('compositionstart', handleCompositionStart, true);
    document.addEventListener('compositionend', handleCompositionEnd, true);
    document.addEventListener('paste', handlePaste, true);
    document.addEventListener('cut', handleCut, true);
    document.addEventListener('input', handleInput, true);
    document.addEventListener('focusin', handleFocusIn, true);

    const stopSubmitObserver = adapter.observeSubmit(document, ({ editors }) => {
      if (editors.length > 0) {
        for (const editor of editors) {
          const text = editor.isConnected ? adapter.readPlainText(editor) : null;
          recorder.markSubmitIntent(editor, text);
        }
      } else {
        recorder.markSubmitIntent(null, null);
      }
      syncObserverState();
    });

    const handleRuntimeMessage = (
      rawMessage: unknown,
      _sender: unknown,
      sendResponse: (response: GetLiveDraftResponse) => void,
    ) => {
      const msg = rawMessage as Partial<RuntimeMessage> | null;
      if (!msg || msg.type !== 'typeproof:get-live-draft') return undefined;

      const draft = recorder.getLiveDraft(
        (ed) => adapter.readPlainText(ed),
        (ed) => ed.isConnected,
      );
      sendResponse({ draft });
      return false;
    };

    browser.runtime.onMessage.addListener(handleRuntimeMessage);

    // Use WXT context invalidation instead of pagehide so bfcache navigations keep recording intact
    ctx.onInvalidated(() => {
      stopSubmitObserver();
      observer.disconnect();
      isObserving = false;
      document.removeEventListener('beforeinput', handleBeforeInput, true);
      document.removeEventListener('keydown', handleKeydown, true);
      document.removeEventListener('compositionstart', handleCompositionStart, true);
      document.removeEventListener('compositionend', handleCompositionEnd, true);
      document.removeEventListener('paste', handlePaste, true);
      document.removeEventListener('cut', handleCut, true);
      document.removeEventListener('input', handleInput, true);
      document.removeEventListener('focusin', handleFocusIn, true);
      browser.runtime.onMessage.removeListener(handleRuntimeMessage);
    });
  },
});
