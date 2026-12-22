import { COPY } from '../core/i18n';
import { deriveMetrics, formatAxisTime, formatReceiptDate } from '../core/stats';
import type { CardStyle, EcgTheme, Locale, ProofRecord } from '../core/types';

export interface RenderCardOptions {
  style: CardStyle;
  locale: Locale;
  ecgTheme?: EcgTheme;
  scale?: number;
}

const FONT_SANS =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", sans-serif';
const FONT_MONO =
  'ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, "Liberation Mono", monospace';

const CJK_OR_WIDE_CHAR = /[\u2E80-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]/;
const NO_LINE_START_PUNCT = /^[，。！？；：、）】》」』,.!?;:)\]]$/;

/**
 * Wrap mixed CJK + Latin text to fit within maxWidth and maxLines,
 * truncating overflow cleanly with an ellipsis ("…").
 */
export function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const normalized = rawText.replace(/\s+/g, ' ').trim();
  if (!normalized) return [''];

  // Tokenize into words/spaces for Latin and individual chars for CJK,
  // keeping closing punctuation attached to the preceding token (CJK kinsoku)
  const tokens: string[] = [];
  let buffer = '';
  for (const ch of Array.from(normalized)) {
    if (NO_LINE_START_PUNCT.test(ch)) {
      if (buffer) {
        buffer += ch;
      } else if (tokens.length > 0 && tokens[tokens.length - 1] !== ' ') {
        tokens[tokens.length - 1] = `${tokens[tokens.length - 1]}${ch}`;
      } else {
        tokens.push(ch);
      }
      continue;
    }
    if (CJK_OR_WIDE_CHAR.test(ch) || ch === ' ') {
      if (buffer) {
        tokens.push(buffer);
        buffer = '';
      }
      tokens.push(ch);
    } else {
      buffer += ch;
    }
  }
  if (buffer) tokens.push(buffer);

  const lines: string[] = [];
  let current = '';
  let truncated = false;

  const pushTokenOverflowSafe = (token: string) => {
    // Split an overlong non-CJK word character by character
    for (const ch of Array.from(token)) {
      if (ctx.measureText(current + ch).width <= maxWidth) {
        current += ch;
      } else {
        if (lines.length + 1 >= maxLines) {
          truncated = true;
          return;
        }
        lines.push(current);
        current = ch;
      }
    }
  };

  for (const token of tokens) {
    if (current === '' && token === ' ') continue;

    const candidate = current + token;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    if (lines.length + 1 >= maxLines) {
      // Fill as much as fits on the last line before truncating
      for (const ch of Array.from(token)) {
        if (ctx.measureText(current + ch).width <= maxWidth) {
          current += ch;
        } else {
          break;
        }
      }
      truncated = true;
      break;
    }

    if (current.length > 0) {
      lines.push(current.trimEnd());
      current = '';
      if (token === ' ') continue;
    }

    if (ctx.measureText(token).width <= maxWidth) {
      current = token;
    } else {
      pushTokenOverflowSafe(token);
      if (truncated) break;
    }
  }

  if (current.length > 0 && lines.length < maxLines) {
    lines.push(current.trimEnd());
  }

  if (truncated && lines.length > 0) {
    let last = lines[lines.length - 1] ?? '';
    while (last.length > 0 && ctx.measureText(`${last}…`).width > maxWidth) {
      const chars = Array.from(last);
      chars.pop();
      last = chars.join('').trimEnd();
    }
    lines[lines.length - 1] = `${last}…`;
  }

  return lines.slice(0, maxLines);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawReceiptSawtoothPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  bodyHeight: number,
  toothHeight: number,
  teethCount: number,
): void {
  const toothW = w / teethCount;
  const topBaseY = y + toothHeight;
  const bottomBaseY = topBaseY + bodyHeight;

  ctx.beginPath();
  ctx.moveTo(x, topBaseY);
  // Top serrated teeth
  for (let i = 0; i < teethCount; i += 1) {
    const midX = x + (i + 0.5) * toothW;
    const nextX = x + (i + 1) * toothW;
    ctx.lineTo(midX, y);
    ctx.lineTo(nextX, topBaseY);
  }
  // Right edge
  ctx.lineTo(x + w, bottomBaseY);
  // Bottom serrated teeth (right to left)
  for (let i = teethCount - 1; i >= 0; i -= 1) {
    const midX = x + (i + 0.5) * toothW;
    const prevX = x + i * toothW;
    ctx.lineTo(midX, bottomBaseY + toothHeight);
    ctx.lineTo(prevX, bottomBaseY);
  }
  ctx.closePath();
}

function drawDashedDivider(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(x1, y + 0.5);
  ctx.lineTo(x2, y + 0.5);
  ctx.stroke();
  ctx.restore();
}

function renderThermalReceipt(
  canvas: HTMLCanvasElement,
  record: ProofRecord,
  locale: Locale,
  scale: number,
): { width: number; height: number } {
  const t = COPY[locale];
  const metrics = deriveMetrics(record);

  const stagePadX = 24;
  const stagePadY = 24;
  const cardW = 340;
  const innerPadX = 22;
  const contentW = cardW - innerPadX * 2; // 296
  const toothH = 8;
  const teethCount = 24;

  // Measure wrapped excerpt lines before computing final canvas height
  const measureCtx = canvas.getContext('2d');
  if (!measureCtx) throw new Error('Canvas 2D context unavailable');
  measureCtx.font = `400 13px ${FONT_SANS}`;
  const excerptText = record.text.trim() || t.emptyExcerpt;
  const excerptLines = wrapCanvasText(measureCtx, excerptText, contentW, 3);
  const excerptLineH = 20;
  const excerptBlockH = Math.max(1, excerptLines.length) * excerptLineH;

  // Compute exact vertical rhythm (matching prototype spacing)
  const topPad = 20;
  const headerH = 56; // date row + brand + sub
  const divGap = 26; // 13 top + 13 bottom
  const stripSectionH = 62; // label (18) + box (44)
  const rowsSectionH = 5 * 22 - 4; // 5 bill rows
  const footerH = 34;
  const bottomPad = 20;

  const bodyH =
    topPad +
    headerH +
    divGap +
    excerptBlockH +
    divGap +
    stripSectionH +
    divGap +
    rowsSectionH +
    divGap +
    footerH +
    bottomPad;

  const logicalW = cardW + stagePadX * 2;
  const logicalH = bodyH + toothH * 2 + stagePadY * 2;

  canvas.width = Math.round(logicalW * scale);
  canvas.height = Math.round(logicalH * scale);

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.textBaseline = 'top';

  // Matte warm paper studio backdrop
  ctx.fillStyle = '#eceae4';
  ctx.fillRect(0, 0, logicalW, logicalH);

  // Paper body with sawtooth edges & realistic drop shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.14)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 8;
  drawReceiptSawtoothPath(ctx, stagePadX, stagePadY, cardW, bodyH, toothH, teethCount);
  ctx.fillStyle = '#faf8f3';
  ctx.fill();
  ctx.restore();

  const leftX = stagePadX + innerPadX;
  const rightX = stagePadX + cardW - innerPadX;
  let y = stagePadY + toothH + topPad;

  // Top date & ID
  ctx.font = `400 11px ${FONT_MONO}`;
  ctx.fillStyle = '#57534e';
  ctx.textAlign = 'left';
  ctx.fillText(formatReceiptDate(record.updatedAt), leftX, y);
  ctx.textAlign = 'right';
  ctx.fillText(record.shortId, rightX, y);
  y += 18;

  // Brand title
  ctx.textAlign = 'left';
  ctx.font = `700 15px ${locale === 'zh' ? FONT_SANS : FONT_MONO}`;
  ctx.fillStyle = '#1c1b18';
  ctx.fillText(t.rcBrand, leftX, y);
  y += 22;

  // Subtitle
  ctx.font = `400 10.5px ${FONT_MONO}`;
  ctx.fillStyle = '#78716c';
  ctx.fillText(t.rcSub(record.siteLabel), leftX, y);
  y += 16;

  // Divider 1
  y += 13;
  drawDashedDivider(ctx, leftX, rightX, y, '#c7c2b8');
  y += 13;

  // Excerpt (up to 3 lines)
  ctx.font = `400 13px ${FONT_SANS}`;
  ctx.fillStyle = '#292524';
  ctx.textAlign = 'left';
  for (const line of excerptLines) {
    ctx.fillText(line, leftX, y);
    y += excerptLineH;
  }

  // Divider 2
  y += 13;
  drawDashedDivider(ctx, leftX, rightX, y, '#c7c2b8');
  y += 13;

  // Rhythm strip header + legend
  ctx.font = `400 10.5px ${FONT_MONO}`;
  ctx.fillStyle = '#78716c';
  ctx.textAlign = 'left';
  ctx.fillText(t.rcStripTitle, leftX, y);

  // Right-aligned legend: [dot] KEY   [dot] DEL
  ctx.font = `400 10.5px ${FONT_SANS}`;
  const delW = ctx.measureText(t.rcLegDel).width;
  const keyW = ctx.measureText(t.rcLegKey).width;
  const delTextX = rightX - delW;
  const delDotX = delTextX - 9;
  const keyTextX = delDotX - 10 - keyW;
  const keyDotX = keyTextX - 9;

  ctx.fillStyle = '#1c1b18';
  ctx.fillRect(keyDotX, y + 3, 6, 6);
  ctx.fillStyle = '#78716c';
  ctx.fillText(t.rcLegKey, keyTextX, y);

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(delDotX, y + 3, 6, 6);
  ctx.fillStyle = '#78716c';
  ctx.fillText(t.rcLegDel, delTextX, y);

  y += 18;

  // Rhythm pulse strip box
  const stripH = 44;
  drawRoundedRectPath(ctx, leftX, y, contentW, stripH, 2);
  ctx.fillStyle = '#f3f0e8';
  ctx.fill();
  ctx.strokeStyle = '#e5e0d5';
  ctx.lineWidth = 1;
  ctx.stroke();

  const bins = record.bins.length > 0 ? record.bins : [{ type: 0, del: 0, paste: 0 }];
  const step = contentW / bins.length;
  const bw = Math.max(1.5, step - 1.6);
  const maxVal = Math.max(6, ...bins.map((b) => Math.max(b.type, b.del)));

  for (let i = 0; i < bins.length; i += 1) {
    const b = bins[i];
    if (!b) continue;
    const bx = leftX + i * step + 0.8;

    if (b.paste > 0) {
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(bx, y + 4, bw, stripH - 8);
      ctx.restore();
      continue;
    }

    if (b.type > 0) {
      const bh = Math.max(3, (b.type / maxVal) * (stripH - 14));
      ctx.fillStyle = '#1c1b18';
      ctx.fillRect(bx, y + stripH - 6 - bh, bw, bh);
    }

    if (b.del > 0) {
      const dh = Math.max(4, (b.del / maxVal) * (stripH - 12));
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(bx, y + 4, bw, dh);
      ctx.restore();
    }
  }

  y += stripH;

  // Divider 3
  y += 13;
  drawDashedDivider(ctx, leftX, rightX, y, '#c7c2b8');
  y += 13;

  // 5 receipt rows
  const rows: Array<{ k: string; v: string; warn?: boolean }> = [
    { k: t.rkDur, v: t.durReceipt(metrics.minutes, metrics.seconds) },
    { k: t.rkKeys, v: String(record.keys) },
    { k: t.rkDel, v: `${record.dels} (${metrics.delPctText}%)` },
    { k: t.rkPaste, v: t.pasteUnit(record.pastedChars), warn: metrics.isMixed },
    { k: t.rkPause, v: `${record.maxPauseSec}s` },
  ];

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) continue;
    ctx.textAlign = 'left';
    ctx.font = `400 11.5px ${locale === 'zh' ? FONT_SANS : FONT_MONO}`;
    ctx.fillStyle = '#57534e';
    ctx.fillText(row.k, leftX, y);

    ctx.textAlign = 'right';
    ctx.font = `600 12px ${FONT_MONO}`;
    ctx.fillStyle = row.warn ? '#c2410c' : '#1c1b18';
    ctx.fillText(row.v, rightX, y);
    y += i < rows.length - 1 ? 22 : 18;
  }

  // Divider 4
  y += 13;
  drawDashedDivider(ctx, leftX, rightX, y, '#c7c2b8');
  y += 13;

  // Footer: left = final char count ONLY (never NO CLOUD / LOCAL ONLY); right = tilted stamp
  ctx.textAlign = 'left';
  ctx.font = `400 10.5px ${FONT_MONO}`;
  ctx.fillStyle = '#78716c';
  ctx.fillText(t.charsFinal(record.finalChars), leftX, y + 11);

  const stampText = metrics.isMixed ? t.stampMixed(metrics.pasteRatio) : t.stampManual;
  const stampColor = metrics.isMixed ? '#c2410c' : '#1c1b18';
  ctx.font = `700 10.5px ${locale === 'zh' ? FONT_SANS : FONT_MONO}`;
  const stampTextW = ctx.measureText(stampText).width;
  const stampPadX = 9;
  const stampBoxW = stampTextW + stampPadX * 2;
  const stampBoxH = 24;
  const stampCenterX = rightX - stampBoxW / 2 - 2;
  const stampCenterY = y + 16;

  ctx.save();
  ctx.translate(stampCenterX, stampCenterY);
  ctx.rotate((-3 * Math.PI) / 180);
  ctx.strokeStyle = stampColor;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-stampBoxW / 2, -stampBoxH / 2, stampBoxW, stampBoxH);
  ctx.fillStyle = stampColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(stampText, 0, 0.5);
  ctx.restore();

  return { width: logicalW, height: logicalH };
}

function renderTypingEcg(
  canvas: HTMLCanvasElement,
  record: ProofRecord,
  locale: Locale,
  theme: EcgTheme,
  scale: number,
): { width: number; height: number } {
  const t = COPY[locale];
  const metrics = deriveMetrics(record);
  const isLight = theme === 'light';

  const palette = isLight
    ? {
        stageBg: '#eff0f2',
        cardBg: '#ffffff',
        cardBorder: '#e4e4e7',
        shadow: 'rgba(0, 0, 0, 0.08)',
        brand: '#71717a',
        verdict: '#18181b',
        verdictMixed: '#ea580c',
        excerpt: '#3f3f46',
        waveBg: '#fafafa',
        waveBorder: '#e4e4e7',
        axisBorder: '#ececee',
        grid: '#ededef',
        baseline: '#d4d4d8',
        typeStroke: '#16a34a',
        typeFillAlpha: 0.1,
        delStroke: '#ef4444',
        pasteColor: '#f97316',
        pauseBg: '#ffffff',
        pauseText: '#71717a',
        statsBorder: '#ececee',
        statVal: '#18181b',
        statRed: '#dc2626',
        statWarn: '#ea580c',
        statLbl: '#71717a',
      }
    : {
        stageBg: '#1b1e23',
        cardBg: '#111315',
        cardBorder: '#26292e',
        shadow: 'rgba(0, 0, 0, 0.32)',
        brand: '#a1a1aa',
        verdict: '#e4e4e7',
        verdictMixed: '#fb923c',
        excerpt: '#d4d4d8',
        waveBg: '#0b0d0f',
        waveBorder: '#1f2227',
        axisBorder: '#1a1d21',
        grid: '#181b20',
        baseline: '#272b33',
        typeStroke: '#22c55e',
        typeFillAlpha: 0.12,
        delStroke: '#ef4444',
        pasteColor: '#f97316',
        pauseBg: '#111315',
        pauseText: '#a1a1aa',
        statsBorder: '#22252a',
        statVal: '#fafafa',
        statRed: '#f87171',
        statWarn: '#fb923c',
        statLbl: '#71717a',
      };

  const stagePad = 20;
  const cardW = 420;
  const padX = 22;
  const padY = 20;
  const contentW = cardW - padX * 2; // 376

  const measureCtx = canvas.getContext('2d');
  if (!measureCtx) throw new Error('Canvas 2D context unavailable');
  measureCtx.font = `400 13.5px ${FONT_SANS}`;
  const excerptText = record.text.trim() || t.emptyExcerpt;
  const excerptLines = wrapCanvasText(measureCtx, excerptText, contentW, 2);
  const excerptLineH = 21;
  const excerptBlockH = Math.max(1, excerptLines.length) * excerptLineH;

  const topRowH = 28;
  const excerptGapBottom = 16;
  const wavePlotH = 116;
  const axisH = 26;
  const waveBoxH = wavePlotH + axisH;
  const waveGapBottom = 16;
  const statsTopPad = 14;
  const statsH = 42;

  const cardH =
    padY +
    topRowH +
    excerptBlockH +
    excerptGapBottom +
    waveBoxH +
    waveGapBottom +
    statsTopPad +
    statsH +
    padY;

  const logicalW = cardW + stagePad * 2;
  const logicalH = cardH + stagePad * 2;

  canvas.width = Math.round(logicalW * scale);
  canvas.height = Math.round(logicalH * scale);

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.textBaseline = 'top';

  // Stage background
  ctx.fillStyle = palette.stageBg;
  ctx.fillRect(0, 0, logicalW, logicalH);

  // Card body + shadow
  ctx.save();
  ctx.shadowColor = palette.shadow;
  ctx.shadowBlur = 24;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 10;
  drawRoundedRectPath(ctx, stagePad, stagePad, cardW, cardH, 14);
  ctx.fillStyle = palette.cardBg;
  ctx.fill();
  ctx.restore();

  drawRoundedRectPath(ctx, stagePad + 0.5, stagePad + 0.5, cardW - 1, cardH - 1, 14);
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 1;
  ctx.stroke();

  const leftX = stagePad + padX;
  const rightX = stagePad + cardW - padX;
  let y = stagePad + padY;

  // Top bar: status dot + title | verdict
  ctx.beginPath();
  ctx.arc(leftX + 3.5, y + 7, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = metrics.isMixed ? '#f97316' : '#22c55e';
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.font = `500 12px ${FONT_SANS}`;
  ctx.fillStyle = palette.brand;
  ctx.fillText(t.ecgBrand, leftX + 14, y);

  ctx.textAlign = 'right';
  ctx.font = `600 11.5px ${FONT_MONO}`;
  ctx.fillStyle = metrics.isMixed ? palette.verdictMixed : palette.verdict;
  ctx.fillText(
    metrics.isMixed ? t.ecgMixed(metrics.pasteRatio) : t.ecgManual,
    rightX,
    y + 0.5,
  );
  y += topRowH;

  // Excerpt (max 2 lines)
  ctx.textAlign = 'left';
  ctx.font = `400 13.5px ${FONT_SANS}`;
  ctx.fillStyle = palette.excerpt;
  for (const line of excerptLines) {
    ctx.fillText(line, leftX, y);
    y += excerptLineH;
  }
  y += excerptGapBottom;

  // Oscilloscope wave box
  const waveX = leftX;
  const waveY = y;

  ctx.save();
  drawRoundedRectPath(ctx, waveX, waveY, contentW, waveBoxH, 8);
  ctx.fillStyle = palette.waveBg;
  ctx.fill();
  ctx.clip();

  // Oscilloscope grid
  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1;
  for (let gx = 24; gx < contentW; gx += 24) {
    ctx.beginPath();
    ctx.moveTo(waveX + gx + 0.5, waveY);
    ctx.lineTo(waveX + gx + 0.5, waveY + wavePlotH);
    ctx.stroke();
  }
  for (let gy = 20; gy < wavePlotH; gy += 22) {
    ctx.beginPath();
    ctx.moveTo(waveX, waveY + gy + 0.5);
    ctx.lineTo(waveX + contentW, waveY + gy + 0.5);
    ctx.stroke();
  }

  // Dashed baseline
  const midY = waveY + 64;
  ctx.save();
  ctx.strokeStyle = palette.baseline;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.moveTo(waveX, midY + 0.5);
  ctx.lineTo(waveX + contentW, midY + 0.5);
  ctx.stroke();
  ctx.restore();

  // Compute waveform points
  const bins = record.bins.length > 0 ? record.bins : [{ type: 0, del: 0, paste: 0 }];
  const maxVal = Math.max(8, ...bins.map((b) => Math.max(b.type, b.del)));
  const plotPadX = 8;
  const step =
    bins.length > 1 ? (contentW - plotPadX * 2) / (bins.length - 1) : 0;

  const typePts: Array<{ x: number; y: number }> = [];

  // Paste vertical markers (drawn beneath main trace)
  for (let i = 0; i < bins.length; i += 1) {
    const b = bins[i];
    if (!b) continue;
    const px = waveX + plotPadX + i * step;
    const pyUp = midY - (b.type / maxVal) * 46;
    typePts.push({ x: px, y: pyUp });

    if (b.paste > 0) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = palette.pasteColor;
      ctx.fillRect(px - 3, waveY + 10, 6, wavePlotH - 20);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = palette.pasteColor;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(px, waveY + 10);
      ctx.lineTo(px, waveY + wavePlotH - 10);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Green upward typing area fill
  const firstPt = typePts[0];
  const lastPt = typePts[typePts.length - 1];
  if (firstPt && lastPt) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(waveX + plotPadX, midY);
    for (const pt of typePts) {
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.lineTo(lastPt.x, midY);
    ctx.closePath();
    ctx.globalAlpha = palette.typeFillAlpha;
    ctx.fillStyle = palette.typeStroke;
    ctx.fill();
    ctx.restore();

    // Green upward typing polyline
    ctx.save();
    ctx.strokeStyle = palette.typeStroke;
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(firstPt.x, firstPt.y);
    for (let i = 1; i < typePts.length; i += 1) {
      const pt = typePts[i];
      if (pt) ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Red downward backspace spikes
  ctx.save();
  ctx.strokeStyle = palette.delStroke;
  ctx.lineWidth = 1.8;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (let i = 0; i < bins.length; i += 1) {
    const b = bins[i];
    if (!b || b.del <= 0) continue;
    const px = waveX + plotPadX + i * step;
    const pyDn = midY + Math.min(42, (b.del / maxVal) * 42 + 4);
    const halfSpan = Math.max(2.5, step * 0.45);
    const xL = Math.max(waveX + 4, px - halfSpan);
    const xR = Math.min(waveX + contentW - 4, px + halfSpan);
    ctx.beginPath();
    ctx.moveTo(xL, midY);
    ctx.lineTo(px, pyDn);
    ctx.lineTo(xR, midY);
    ctx.stroke();
  }
  ctx.restore();

  // Longest pause annotation (>= 10s)
  if (record.pausePos !== null && record.maxPauseSec >= 10) {
    const label = t.pauseTag(record.maxPauseSec);
    ctx.font = `500 9.5px ${FONT_MONO}`;
    const labelW = Math.max(66, ctx.measureText(label).width + 16);
    const labelH = 16;
    const rawCenterX = waveX + record.pausePos * contentW;
    const centerX = Math.max(
      waveX + labelW / 2 + 8,
      Math.min(waveX + contentW - labelW / 2 - 8, rawCenterX),
    );
    const boxX = centerX - labelW / 2;
    const boxY = midY - 22;

    drawRoundedRectPath(ctx, boxX, boxY, labelW, labelH, 3);
    ctx.fillStyle = palette.pauseBg;
    ctx.fill();
    ctx.strokeStyle = palette.baseline;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = palette.pauseText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, centerX, boxY + labelH / 2 + 0.5);
    ctx.textBaseline = 'top';
  }

  // Axis footer inside wave box
  const axisY = waveY + wavePlotH;
  ctx.strokeStyle = palette.axisBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(waveX, axisY + 0.5);
  ctx.lineTo(waveX + contentW, axisY + 0.5);
  ctx.stroke();

  ctx.font = `400 10.5px ${FONT_MONO}`;
  ctx.fillStyle = '#71717a';
  ctx.textAlign = 'left';
  ctx.fillText('00:00', waveX + 10, axisY + 7);
  ctx.textAlign = 'right';
  ctx.fillText(formatAxisTime(record.durationSec), waveX + contentW - 10, axisY + 7);

  // Center axis legend: — 输入   — 删除
  ctx.font = `400 10.5px ${FONT_SANS}`;
  const inW = ctx.measureText(t.ecgLegIn).width;
  const delW = ctx.measureText(t.ecgLegDel).width;
  const totalLegW = 8 + 4 + inW + 12 + 8 + 4 + delW;
  let lx = waveX + (contentW - totalLegW) / 2;

  ctx.fillStyle = palette.typeStroke;
  ctx.fillRect(lx, axisY + 12, 8, 2);
  lx += 12;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#71717a';
  ctx.fillText(t.ecgLegIn, lx, axisY + 7);
  lx += inW + 12;

  ctx.fillStyle = palette.delStroke;
  ctx.fillRect(lx, axisY + 12, 8, 2);
  lx += 12;
  ctx.fillStyle = '#71717a';
  ctx.fillText(t.ecgLegDel, lx, axisY + 7);

  ctx.restore();

  // Wave box outer border
  drawRoundedRectPath(ctx, waveX + 0.5, waveY + 0.5, contentW - 1, waveBoxH - 1, 8);
  ctx.strokeStyle = palette.waveBorder;
  ctx.lineWidth = 1;
  ctx.stroke();

  y += waveBoxH + waveGapBottom;

  // Bottom 4-column stats border
  ctx.strokeStyle = palette.statsBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(leftX, y + 0.5);
  ctx.lineTo(rightX, y + 0.5);
  ctx.stroke();
  y += statsTopPad;

  const stats: Array<{ val: string; lbl: string; color: string }> = [
    {
      val: t.durShort(metrics.minutes, metrics.seconds),
      lbl: t.elDur,
      color: palette.statVal,
    },
    {
      val: String(record.keys),
      lbl: t.elKeys,
      color: palette.statVal,
    },
    {
      val: String(record.dels),
      lbl: t.elDel,
      color: palette.statRed,
    },
    {
      val: String(record.pastedChars),
      lbl: t.elPaste,
      color: metrics.isMixed ? palette.statWarn : palette.statVal,
    },
  ];

  const colW = contentW / 4;
  for (let i = 0; i < stats.length; i += 1) {
    const item = stats[i];
    if (!item) continue;
    const colX = leftX + i * colW;
    ctx.textAlign = 'left';
    ctx.font = `600 16px ${FONT_MONO}`;
    ctx.fillStyle = item.color;
    ctx.fillText(item.val, colX, y);

    ctx.font = `400 11px ${FONT_SANS}`;
    ctx.fillStyle = palette.statLbl;
    ctx.fillText(item.lbl, colX, y + 22);
  }

  return { width: logicalW, height: logicalH };
}

/**
 * Render a ProofRecord to an HTMLCanvasElement at high DPI (default 3x).
 * Returns the logical CSS width & height for crisp responsive preview display.
 */
export function renderProofCardToCanvas(
  canvas: HTMLCanvasElement,
  record: ProofRecord,
  options: RenderCardOptions,
): { width: number; height: number } {
  const scale = options.scale ?? 3;
  if (options.style === 'ecg') {
    return renderTypingEcg(canvas, record, options.locale, options.ecgTheme ?? 'dark', scale);
  }
  return renderThermalReceipt(canvas, record, options.locale, scale);
}
