import { describe, expect, it, vi } from 'vitest';
import { COPY } from '../core/i18n';
import type { EcgTheme, Locale, ProofRecord } from '../core/types';
import { renderProofCardToCanvas } from './card-canvas';

interface RecordedTextCall {
  text: string;
  x: number;
  y: number;
  textAlign: CanvasTextAlign;
}

function createMockCanvas() {
  const textCalls: RecordedTextCall[] = [];
  const arcCalls: Array<unknown[]> = [];

  const ctx = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    textAlign: 'left' as CanvasTextAlign,
    textBaseline: 'alphabetic' as CanvasTextBaseline,
    setTransform: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    clip: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    setLineDash: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn((...args: unknown[]) => {
      arcCalls.push(args);
    }),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
    fillText: vi.fn((text: string, x: number, y: number) => {
      textCalls.push({ text, x, y, textAlign: ctx.textAlign });
    }),
  };

  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => ctx),
  } as unknown as HTMLCanvasElement;

  return { canvas, ctx, textCalls, arcCalls };
}

function makeRecord(overrides: Partial<ProofRecord> = {}): ProofRecord {
  return {
    id: 'rec-1',
    shortId: '#A1B2',
    isLive: false,
    siteId: 'x',
    siteLabel: 'X.COM',
    text: 'Every single character here was typed by hand.',
    finalChars: 46,
    startedAt: 1_700_000_000_000,
    updatedAt: 1_700_000_120_000,
    durationSec: 120,
    keys: 240,
    dels: 18,
    pastedChars: 0,
    maxPauseSec: 12,
    pausePos: 0.45,
    bins: [
      { type: 4, del: 0, paste: 0 },
      { type: 8, del: 2, paste: 0 },
      { type: 2, del: 0, paste: 0 },
      { type: 6, del: 1, paste: 0 },
    ],
    log: [],
    ...overrides,
  };
}

describe('card-canvas rendering layout and visual restraint', () => {
  const cases: Array<{ locale: Locale; ecgTheme: EcgTheme; expectedBrand: string }> = [
    { locale: 'zh', ecgTheme: 'dark', expectedBrand: COPY.zh.ecgBrand },
    { locale: 'zh', ecgTheme: 'light', expectedBrand: COPY.zh.ecgBrand },
    { locale: 'en', ecgTheme: 'dark', expectedBrand: COPY.en.ecgBrand },
    { locale: 'en', ecgTheme: 'light', expectedBrand: COPY.en.ecgBrand },
  ];

  for (const { locale, ecgTheme, expectedBrand } of cases) {
    it(`renders ECG (${locale}/${ecgTheme}) without status dot and left-aligns the title`, () => {
      const { canvas, textCalls, arcCalls } = createMockCanvas();
      const record = makeRecord();

      const size = renderProofCardToCanvas(canvas, record, {
        style: 'ecg',
        locale,
        ecgTheme,
        scale: 3,
      });

      expect(size.width).toBe(460);
      expect(canvas.width).toBe(460 * 3);
      expect(arcCalls).toHaveLength(0);

      const titleCall = textCalls.find((call) => call.text === expectedBrand);
      const excerptCall = textCalls.find((call) => call.text.startsWith('Every single'));
      const firstStatCall = textCalls.find((call) => call.text === COPY[locale].elDur);

      expect(titleCall).toBeDefined();
      expect(excerptCall).toBeDefined();
      expect(firstStatCall).toBeDefined();
      expect(titleCall?.textAlign).toBe('left');
      expect(titleCall?.x).toBe(42);
      expect(titleCall?.x).toBe(excerptCall?.x);
      expect(titleCall?.x).toBe(firstStatCall?.x);
    });
  }

  it('renders mixed-paste ECG without status dot and keeps title flush left', () => {
    const { canvas, textCalls, arcCalls } = createMockCanvas();
    const record = makeRecord({
      pastedChars: 20,
      bins: [
        { type: 4, del: 0, paste: 0 },
        { type: 0, del: 0, paste: 1 },
        { type: 6, del: 1, paste: 0 },
      ],
    });

    renderProofCardToCanvas(canvas, record, {
      style: 'ecg',
      locale: 'zh',
      ecgTheme: 'dark',
    });

    expect(arcCalls).toHaveLength(0);
    const titleCall = textCalls.find((call) => call.text === COPY.zh.ecgBrand);
    expect(titleCall?.x).toBe(42);
  });

  it('renders receipt card cleanly without decorative dots', () => {
    const { canvas, textCalls, arcCalls } = createMockCanvas();
    const record = makeRecord();

    renderProofCardToCanvas(canvas, record, {
      style: 'receipt',
      locale: 'zh',
    });

    expect(arcCalls).toHaveLength(0);
    expect(textCalls.some((call) => call.text === COPY.zh.rcBrand)).toBe(true);
  });
});
