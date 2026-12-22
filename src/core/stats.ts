import type { KeystrokeEvent, ProofRecord, RhythmBin } from './types';

export const DEFAULT_BIN_COUNT = 60;
export const ECG_PAUSE_ANNOTATION_MIN_SEC = 10;

export interface DerivedMetrics {
  durationSec: number;
  minutes: number;
  seconds: number;
  delPctText: string;
  isMixed: boolean;
  pasteRatio: number;
}

/**
 * Bucket raw timestamped keystroke events into evenly spaced rhythm bins
 * suitable for both the Thermal Receipt pulse strip and the ECG waveform.
 */
export function buildRhythmBins(
  events: readonly KeystrokeEvent[],
  startedAt: number,
  endedAt: number,
  binCount: number = DEFAULT_BIN_COUNT,
): RhythmBin[] {
  const safeCount = Math.max(1, Math.floor(binCount));
  const bins: RhythmBin[] = Array.from({ length: safeCount }, () => ({
    type: 0,
    del: 0,
    paste: 0,
  }));

  if (events.length === 0 || startedAt <= 0) {
    return bins;
  }

  const span = Math.max(1000, endedAt - startedAt);
  for (const ev of events) {
    const ratio = Math.max(0, Math.min(1, (ev.t - startedAt) / span));
    const idx = Math.min(safeCount - 1, Math.floor(ratio * (safeCount - 1)));
    const bin = bins[idx];
    if (!bin) continue;
    if (ev.kind === 'del') {
      bin.del += 1;
    } else if (ev.kind === 'paste') {
      bin.paste += 1;
    } else {
      bin.type += 1;
    }
  }

  return bins;
}

/**
 * Compute normalized pause position [0.14..0.86] for ECG annotation
 * when maxPauseSec meets the minimum display threshold.
 */
export function computePausePosition(
  startedAt: number,
  endedAt: number,
  maxPauseSec: number,
  maxPauseMidTime: number | null,
): number | null {
  if (maxPauseSec < ECG_PAUSE_ANNOTATION_MIN_SEC || maxPauseMidTime === null || startedAt <= 0) {
    return null;
  }
  const span = Math.max(1000, endedAt - startedAt);
  const raw = (maxPauseMidTime - startedAt) / span;
  return Math.max(0.14, Math.min(0.86, raw));
}

export function deriveMetrics(record: Pick<ProofRecord, 'durationSec' | 'keys' | 'dels' | 'pastedChars' | 'finalChars'>): DerivedMetrics {
  const durationSec = Math.max(0, Math.round(record.durationSec));
  const minutes = Math.floor(durationSec / 60);
  const seconds = durationSec % 60;
  const delPctText = record.keys > 0 ? ((record.dels / record.keys) * 100).toFixed(1) : '0.0';
  const isMixed = record.pastedChars > 0;

  let pasteRatio = 0;
  if (isMixed) {
    if (record.finalChars > 0) {
      pasteRatio = Math.min(100, Math.max(1, Math.round((record.pastedChars / record.finalChars) * 100)));
    } else {
      pasteRatio = 100;
    }
  }

  return {
    durationSec,
    minutes,
    seconds,
    delPctText,
    isMixed,
    pasteRatio,
  };
}

export function formatAxisTime(sec: number): string {
  const clamped = Math.max(0, Math.round(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatReceiptDate(timestampMs: number): string {
  const d = new Date(timestampMs);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

export function createShortId(siteId: string, timestampMs: number, entropy: number = Math.random()): string {
  const prefix = siteId.toUpperCase().slice(0, 2);
  const num = (Math.floor(timestampMs % 10000) + Math.floor(entropy * 9000)) % 9000 + 1000;
  return `#${prefix}-${num}`;
}
