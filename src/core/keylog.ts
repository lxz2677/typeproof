import type { KeyLogEntry, PasteExemptReason } from './types';

export const MIN_PAUSE_LOG_SECONDS = 3;
export const MAX_KEYLOG_ENTRIES = 240;

/**
 * Append an entry to the keystroke log with automatic rules:
 * - Consecutive deletions aggregate into a single `{ kind: 'del', count }` entry.
 * - Keeps at most `maxEntries` most recent items.
 */
export function appendKeyLog(
  log: KeyLogEntry[],
  entry: KeyLogEntry,
  maxEntries: number = MAX_KEYLOG_ENTRIES,
): void {
  if (entry.kind === 'del') {
    const last = log[log.length - 1];
    if (last && last.kind === 'del') {
      last.count += entry.count;
      return;
    }
  }

  log.push(entry);
  if (log.length > maxEntries) {
    log.splice(0, log.length - maxEntries);
  }
}

export function appendPauseIfNeeded(
  log: KeyLogEntry[],
  gapSeconds: number,
  maxEntries: number = MAX_KEYLOG_ENTRIES,
): void {
  if (gapSeconds >= MIN_PAUSE_LOG_SECONDS) {
    appendKeyLog(log, { kind: 'pause', seconds: Math.round(gapSeconds) }, maxEntries);
  }
}

export function appendExemptPaste(
  log: KeyLogEntry[],
  reason: PasteExemptReason,
  detail?: string,
  maxEntries: number = MAX_KEYLOG_ENTRIES,
): void {
  appendKeyLog(
    log,
    detail ? { kind: 'paste-exempt', reason, detail } : { kind: 'paste-exempt', reason },
    maxEntries,
  );
}

/**
 * Format a raw KeyboardEvent's key/code into a concise display token.
 */
export function formatKeyLabel(key: string, code: string): string {
  if (key === ' ') return 'Space';
  if (key === 'Enter') return 'Enter';
  if (key === 'Process') {
    if (code.startsWith('Key')) return code.slice(3).toLowerCase();
    if (code.startsWith('Digit')) return code.slice(5);
    if (code === 'Space') return 'Space';
    if (code === 'Enter') return 'Enter';
    return 'IME';
  }
  return key;
}

const IGNORED_KEYS = new Set([
  'Shift',
  'CapsLock',
  'Tab',
  'Escape',
  'Control',
  'Meta',
  'Alt',
  'AltGraph',
  'OS',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Insert',
  'ContextMenu',
  'Dead',
  'Unidentified',
]);

export function shouldIgnoreKeyEvent(event: {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
}): boolean {
  // Always capture Backspace/Delete even with Cmd/Option/Ctrl modifiers (word/line delete)
  if (event.key === 'Backspace' || event.key === 'Delete') return false;
  if (event.metaKey || event.ctrlKey || event.altKey) return true;
  if (IGNORED_KEYS.has(event.key)) return true;
  if (/^F([1-9]|1[0-2])$/.test(event.key)) return true;
  return false;
}
