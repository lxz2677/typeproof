import { matchSiteAdapter } from '../src/adapters/registry';
import { SessionRecorder } from '../src/core/session';
import { saveArchivedRecord } from '../src/core/storage';
import type { GetLiveDraftResponse, RuntimeMessage } from '../src/core/types';

export default defineContentScript({
  matches: ['https://x.com/*', 'https://twitter.com/*'],
  runAt: 'document_idle',

  main() {
    const adapter = matchSiteAdapter(window.location.href);
    if (!adapter) return;

    const recorder = new SessionRecorder<HTMLElement>({
      siteId: adapter.id,
      siteLabel: adapter.siteLabel,
      onArchive(record) {
        void saveArchivedRecord(record).catch(() => {
          // Ignore storage write failures if extension context was invalidated
        });
      },
    });

    const syncEditorTextDeferred = (editor: HTMLElement) => {
      queueMicrotask(() => {
        if (!editor.isConnected) {
          recorder.handleEditorDisconnected(editor);
          return;
        }
        recorder.syncText(editor, adapter.readPlainText(editor));
      });
    };

    const handleKeydown = (event: KeyboardEvent) => {
      const editor = adapter.resolveEditor(event.target);
      if (!editor) return;
      recorder.recordKeydown(editor, {
        key: event.key,
        code: event.code,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
      });
      syncEditorTextDeferred(editor);
    };

    const handleCompositionEnd = (event: CompositionEvent) => {
      const editor = adapter.resolveEditor(event.target);
      if (!editor) return;
      recorder.recordCompositionEnd(editor, event.data ?? '');
      syncEditorTextDeferred(editor);
    };

    const handlePaste = (event: ClipboardEvent) => {
      const editor = adapter.resolveEditor(event.target);
      if (!editor) return;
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
      setTimeout(() => {
        if (editor.isConnected) {
          recorder.syncText(editor, adapter.readPlainText(editor));
        }
      }, 0);
    };

    const handleCut = (event: ClipboardEvent) => {
      const editor = adapter.resolveEditor(event.target);
      if (!editor) return;
      recorder.recordCut(editor);
      syncEditorTextDeferred(editor);
    };

    const handleInput = (event: Event) => {
      const editor = adapter.resolveEditor(event.target);
      if (!editor) return;
      recorder.syncText(editor, adapter.readPlainText(editor));
    };

    document.addEventListener('keydown', handleKeydown, true);
    document.addEventListener('compositionend', handleCompositionEnd, true);
    document.addEventListener('paste', handlePaste, true);
    document.addEventListener('cut', handleCut, true);
    document.addEventListener('input', handleInput, true);

    const stopSubmitObserver = adapter.observeSubmit(document, ({ editor }) => {
      const text = editor && editor.isConnected ? adapter.readPlainText(editor) : null;
      recorder.markSubmitIntent(editor, text);
    });

    // Observe DOM removals / text clears (e.g. X modal closing or Draft.js resetting after tweet publish)
    let mutationScheduled = false;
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
      });
    });

    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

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

    window.addEventListener('pagehide', () => {
      stopSubmitObserver();
      observer.disconnect();
      document.removeEventListener('keydown', handleKeydown, true);
      document.removeEventListener('compositionend', handleCompositionEnd, true);
      document.removeEventListener('paste', handlePaste, true);
      document.removeEventListener('cut', handleCut, true);
      document.removeEventListener('input', handleInput, true);
      browser.runtime.onMessage.removeListener(handleRuntimeMessage);
    });
  },
});
