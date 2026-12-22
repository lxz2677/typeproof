import type { CardStyle, ProofRecord } from '../core/types';

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Failed to encode proof card PNG'));
      }
    }, 'image/png');
  });
}

export async function copyCanvasAsPng(canvas: HTMLCanvasElement): Promise<void> {
  const blob = await canvasToPngBlob(canvas);
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    throw new Error('Clipboard image API unavailable');
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

export function buildPngFilename(record: ProofRecord, style: CardStyle): string {
  const slug = record.shortId.replace(/[^a-zA-Z0-9-]/g, '').toLowerCase() || 'proof';
  return `typeproof-${style}-${slug}.png`;
}

export async function downloadCanvasAsPng(
  canvas: HTMLCanvasElement,
  record: ProofRecord,
  style: CardStyle,
): Promise<void> {
  const blob = await canvasToPngBlob(canvas);
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = buildPngFilename(record, style);
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
