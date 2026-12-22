import { describe, expect, it } from 'vitest';
import {
  buildRhythmBins,
  computePausePosition,
  deriveMetrics,
  formatAxisTime,
  formatReceiptDate,
} from './stats';

describe('rhythm binning and summary statistics', () => {
  it('buckets key, del, and paste events across the configured bin count', () => {
    const start = 1_700_000_000_000;
    const end = start + 60_000;
    const bins = buildRhythmBins(
      [
        { t: start, kind: 'key' },
        { t: start + 500, kind: 'key' },
        { t: start + 30_000, kind: 'del' },
        { t: start + 45_000, kind: 'paste', weight: 30 },
        { t: end, kind: 'key' },
      ],
      start,
      end,
      60,
    );

    expect(bins).toHaveLength(60);
    expect(bins[0]?.type).toBe(2);
    expect(bins.reduce((sum, b) => sum + b.del, 0)).toBe(1);
    expect(bins.reduce((sum, b) => sum + b.paste, 0)).toBe(1);
    expect(bins[59]?.type).toBe(1);
  });

  it('returns empty zeroed bins when there are no events', () => {
    const bins = buildRhythmBins([], 0, 0, 48);
    expect(bins).toHaveLength(48);
    expect(bins.every((b) => b.type === 0 && b.del === 0 && b.paste === 0)).toBe(true);
  });

  it('computes pause annotation position only for pauses >= 10s and clamps edges', () => {
    const start = 1000;
    const end = 101_000;

    expect(computePausePosition(start, end, 9, 50_000)).toBeNull();
    expect(computePausePosition(start, end, 12, null)).toBeNull();
    expect(computePausePosition(start, end, 15, 51_000)).toBeCloseTo(0.5, 2);
    // Clamped inside [0.14, 0.86] so badge never overflows ECG frame
    expect(computePausePosition(start, end, 15, start + 100)).toBe(0.14);
    expect(computePausePosition(start, end, 15, end - 100)).toBe(0.86);
  });

  it('derives duration, deletion percentage, and paste ratio accurately', () => {
    const manual = deriveMetrics({
      durationSec: 222,
      keys: 612,
      dels: 89,
      pastedChars: 0,
      finalChars: 118,
    });
    expect(manual).toEqual({
      durationSec: 222,
      minutes: 3,
      seconds: 42,
      delPctText: '14.5',
      isMixed: false,
      pasteRatio: 0,
    });

    const mixedTinyShare = deriveMetrics({
      durationSec: 45,
      keys: 500,
      dels: 25,
      pastedChars: 12,
      finalChars: 3000,
    });
    expect(mixedTinyShare.isMixed).toBe(true);
    expect(mixedTinyShare.pasteRatio).toBe(1); // never shows 0% when pastedChars > 0

    const mixedHeavy = deriveMetrics({
      durationSec: 30,
      keys: 10,
      dels: 0,
      pastedChars: 200,
      finalChars: 150,
    });
    expect(mixedHeavy.pasteRatio).toBe(100);
  });

  it('formats axis time and receipt timestamps cleanly', () => {
    expect(formatAxisTime(0)).toBe('00:00');
    expect(formatAxisTime(222)).toBe('03:42');
    expect(formatReceiptDate(new Date(2026, 11, 21, 19, 48).getTime())).toBe(
      '2026-12-21 19:48',
    );
  });
});
