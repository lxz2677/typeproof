import { describe, expect, it } from 'vitest';
import {
  appendKeyLog,
  appendPauseIfNeeded,
  formatKeyLabel,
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
      appendKeyLog(log, { kind: 'key', label: String(i) }, 4);
    }
    expect(log).toEqual([
      { kind: 'key', label: '6' },
      { kind: 'key', label: '7' },
      { kind: 'key', label: '8' },
      { kind: 'key', label: '9' },
    ]);
  });

  it('formats IME Process keys and ignores modifier/navigation keys', () => {
    expect(formatKeyLabel(' ', 'Space')).toBe('Space');
    expect(formatKeyLabel('Enter', 'Enter')).toBe('Enter');
    expect(formatKeyLabel('Process', 'KeyX')).toBe('x');
    expect(formatKeyLabel('Process', 'Digit2')).toBe('2');

    expect(shouldIgnoreKeyEvent({ key: 'Shift' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'ArrowLeft' })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'v', metaKey: true })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'c', ctrlKey: true })).toBe(true);
    expect(shouldIgnoreKeyEvent({ key: 'a' })).toBe(false);
    expect(shouldIgnoreKeyEvent({ key: 'Backspace' })).toBe(false);
    expect(shouldIgnoreKeyEvent({ key: 'Backspace', metaKey: true })).toBe(false);
    expect(shouldIgnoreKeyEvent({ key: 'Backspace', altKey: true })).toBe(false);
    expect(shouldIgnoreKeyEvent({ key: 'Delete', ctrlKey: true })).toBe(false);
  });
});
