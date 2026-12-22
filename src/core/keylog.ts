import type { KeyLogEntry, PasteExemptReason } from './types';

export const MIN_PAUSE_LOG_SECONDS = 3;
export const MAX_KEYLOG_ENTRIES = 240;
export const MAX_KEY_RUN_LENGTH = 24;

const SPECIAL_KEY_LABELS = new Set(['Space', 'Enter', 'Tab', 'Escape', 'IME']);

function isCoalescableKeyLabel(label: string): boolean {
  return label.length > 0 && !SPECIAL_KEY_LABELS.has(label) && !/\s/.test(label);
}

/**
 * Append an entry to the keystroke log with automatic rules:
 * - Consecutive deletions aggregate into a single `{ kind: 'del', count }` entry.
 * - Consecutive printable non-space keystrokes coalesce into readable word/text tokens.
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
  } else if (entry.kind === 'key' && isCoalescableKeyLabel(entry.label)) {
    const last = log[log.length - 1];
    if (
      last &&
      last.kind === 'key' &&
      isCoalescableKeyLabel(last.label) &&
      Array.from(last.label).length + Array.from(entry.label).length <= MAX_KEY_RUN_LENGTH
    ) {
      last.label += entry.label;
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

const PROCESS_MODIFIER_CODES = new Set([
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
  'CapsLock',
  'OSLeft',
  'OSRight',
]);

export function isImeKeyEvent(event: { key: string; isComposing?: boolean }): boolean {
  return Boolean(event.isComposing) || event.key === 'Process';
}

export function shouldIgnoreKeyEvent(event: {
  key: string;
  code?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
}): boolean {
  // Always capture Backspace/Delete even with Cmd/Option/Ctrl modifiers (word/line delete)
  if (event.key === 'Backspace' || event.key === 'Delete') return false;
  if (event.metaKey || event.ctrlKey || event.altKey) return true;
  if (!event.key) return true;
  if (event.key === 'Process') {
    return Boolean(event.code && PROCESS_MODIFIER_CODES.has(event.code));
  }
  if (event.key === 'Enter') return false;
  // Printable keys have a single Unicode code point; all other named keys
  // (modifiers, navigation, F1-F24, media, Dead, Unidentified, etc.) are ignored.
  return Array.from(event.key).length !== 1;
}
