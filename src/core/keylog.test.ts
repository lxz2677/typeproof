import { describe, expect, it } from 'vitest';
import {
  appendKeyLog,
  appendPauseIfNeeded,
  formatKeyLabel,
  isImeKeyEvent,
  MAX_KEY_RUN_LENGTH,
  shouldIgnoreKeyEvent,
} from './keylog';
import type { KeyLogEntry } from './types';

describe('keystroke log aggregation and formatting', () => {
  it('aggregates consecutive deletions into a single counted entry', () => {
    const log: KeyLogEntry[] = [];
    appendKeyLog(log, { kind: 'key', label: 'a' });
    appendKeyLog(log, { kind: 'del', count: 1 });
    appendKeyLog(log, { kind: 'del', count: 1 });
    appendKeyLog(log, { kind: 'del', count: 1 });
    appendKeyLog(log, { kind: 'key', label: 'b' });
    appendKeyLog(log, { kind: 'del', count: 1 });

    expect(log).toEqual([
      { kind: 'key', label: 'a' },
      { kind: 'del', count: 3 },
      { kind: 'key', label: 'b' },
      { kind: 'del', count: 1 },
    ]);
  });

  it('coalesces consecutive printable characters into readable word tokens and splits on special keys', () => {
    const log: KeyLogEntry[] = [];
    for (const ch of 'Typeproof') {
      appendKeyLog(log, { kind: 'key', label: ch });
    }
    appendKeyLog(log, { kind: 'key', label: 'Space' });
    for (const ch of 'v1') {
      appendKeyLog(log, { kind: 'key', label: ch });
    }
    appendKeyLog(log, { kind: 'key', label: 'Enter' });
    appendKeyLog(log, { kind: 'key', label: 'Enter' });
    for (const ch of 'ok!') {
      appendKeyLog(log, { kind: 'key', label: ch });
    }

    expect(log).toEqual([
      { kind: 'key', label: 'Typeproof' },
      { kind: 'key', label: 'Space' },
      { kind: 'key', label: 'v1' },
      { kind: 'key', label: 'Enter' },
      { kind: 'key', label: 'Enter' },
      { kind: 'key', label: 'ok!' },
    ]);
  });

  it('does not split typed English words whose prefixes match special key names like Spaces or Enterprise', () => {
    const log: KeyLogEntry[] = [];
    for (const ch of 'Spaces') {
      appendKeyLog(log, { kind: 'key', label: ch }, undefined, { coalesce: true });
    }
    appendKeyLog(log, { kind: 'key', label: 'Space' }, undefined, { coalesce: false });
    for (const ch of 'Enterprise') {
      appendKeyLog(log, { kind: 'key', label: ch }, undefined, { coalesce: true });
    }
    appendKeyLog(log, { kind: 'key', label: 'Enter' }, undefined, { coalesce: false });
    for (const ch of 'Table') {
      appendKeyLog(log, { kind: 'key', label: ch });
    }

    expect(log).toEqual([
      { kind: 'key', label: 'Spaces' },
      { kind: 'key', label: 'Space' },
      { kind: 'key', label: 'Enterprise' },
      { kind: 'key', label: 'Enter' },
      { kind: 'key', label: 'Table' },
    ]);
  });

  it('splits overly long continuous printable runs at MAX_KEY_RUN_LENGTH', () => {
    const log: KeyLogEntry[] = [];
    const total = MAX_KEY_RUN_LENGTH + 4;
    for (let i = 0; i < total; i += 1) {
      appendKeyLog(log, { kind: 'key', label: 'a' });
    }
    expect(log).toEqual([
      { kind: 'key', label: 'a'.repeat(MAX_KEY_RUN_LENGTH) },
      { kind: 'key', label: 'aaaa' },
    ]);
  });

  it('inserts pause markers only when gap >= 3s', () => {
    const log: KeyLogEntry[] = [];
    appendPauseIfNeeded(log, 2);
    expect(log).toHaveLength(0);

    appendPauseIfNeeded(log, 3);
    appendPauseIfNeeded(log, 14);
    expect(log).toEqual([
      { kind: 'pause', seconds: 3 },
      { kind: 'pause', seconds: 14 },
    ]);
  });

  it('enforces max log length by keeping the latest entries', () => {
    const log: KeyLogEntry[] = [];
    for (let i = 0; i < 10; i += 1) {
      appendKeyLog(log, { kind: 'commit', text: `词${i}` }, 4);
    }
    expect(log).toEqual([
      { kind: 'commit', text: '词6' },
      { kind: 'commit', text: '词7' },
      { kind: 'commit', text: '词8' },
      { kind: 'commit', text: '词9' },
    ]);
  });

  it('formats keys, detects IME events, and ignores modifier/navigation/system keys', () => {
    expect(formatKeyLabel(' ', 'Space')).toBe('Space');
    expect(formatKeyLabel('Enter', 'Enter')).toBe('Enter');
    expect(formatKeyLabel('Process', 'KeyX')).toBe('x');
    expect(formatKeyLabel('Process', 'Digit2')).toBe('2');

    expect(isImeKeyEvent({ key: 'Process' })).toBe(true);
    expect(isImeKeyEvent({ key: 'a', isComposing: true })).toBe(true);
    expect(isImeKeyEvent({ key: 'a', isComposing: false })).toBe(false);

    expect(shouldIgnoreKeyEvent({ key: 'Shift' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'ArrowLeft' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'AudioVolumeUp' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'F13' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'KanaMode' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'Process', code: 'ShiftLeft' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'Process', code: 'CapsLock' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'Process', code: 'Escape' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'Process', code: 'Tab' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'Process', code: 'ArrowDown' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'Process', code: 'Home' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'Process', code: 'PageUp' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'Process', code: 'Insert' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'Process', code: 'ContextMenu' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'Process', code: 'F1' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'Process', code: 'F12' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'Process', code: 'F24' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'Process', code: 'KeyN' })).toBe(false);
    expect(shouldIgnoreKeyEvent({ key: 'v', metaKey: true })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'c', ctrlKey: true })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'a' })).toBe(false);
    expect(shouldIgnoreKeyEvent({ key: '，' })).toBe(false);
    expect(shouldIgnoreKeyEvent({ key: 'Enter' })).toBe(false);
    expect(shouldIgnoreKeyEvent({ key: 'Backspace' })).toBe(false);
    expect(shouldIgnoreKeyEvent({ key: 'Backspace', metaKey: true })).toBe(false);
    expect(shouldIgnoreKeyEvent({ key: 'Backspace', altKey: true })).toBe(false);
    expect(shouldIgnoreKeyEvent({ key: 'Delete', ctrlKey: true })).toBe(false);
  });
});
