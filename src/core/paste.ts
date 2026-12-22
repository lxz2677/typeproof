import type { PasteExemptReason } from './types';

export const SHORT_PASTE_EXEMPT_MAX_CHARS = 10;

export interface PasteInput {
  text: string;
  hasFiles?: boolean;
  hasImage?: boolean;
}

export type PasteAnalysis =
  | {
      exempt: true;
      reason: PasteExemptReason;
      countedChars: 0;
      proseText: string;
      detail?: string;
    }
  | {
      exempt: true;
      reason: 'empty';
      countedChars: 0;
      proseText: '';
    }
  | {
      exempt: false;
      reason: 'prose';
      countedChars: number;
      proseText: string;
    };

const URL_PATTERN = /(?:https?:\/\/|www\.)[A-Za-z0-9\-._~:/?#[\]@!$&'*+,;=%]+/gi;
const MENTION_OR_HASHTAG_PATTERN = /^(?:[@#][\p{L}\p{N}_-]+)(?:\s+[@#][\p{L}\p{N}_-]+)*$/u;
const HAS_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

let graphemeSegmenter: Intl.Segmenter | null = null;

function getSegmenter(): Intl.Segmenter | null {
  if (graphemeSegmenter !== null) return graphemeSegmenter;
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  }
  return graphemeSegmenter;
}

/**
 * Count user-perceived characters (grapheme clusters) so emojis like 👨‍💻 or 🚀
 * count as 1 character instead of multiple UTF-16 code units.
 */
export function countVisibleChars(input: string): number {
  if (!input) return 0;
  const seg = getSegmenter();
  if (seg) {
    let count = 0;
    for (const _ of seg.segment(input)) {
      count += 1;
    }
    return count;
  }
  return Array.from(input).length;
}

/**
 * Strip URLs (http(s)://... and www....) from text and normalize whitespace.
 */
export function stripUrls(input: string): string {
  return input
    .replace(URL_PATTERN, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Analyze a paste event against Typeproof's exemption whitelist:
 * 1. Images / files (without prose text) -> exempt ('image')
 * 2. Pure URL(s) -> exempt ('url')
 * 3. @username / #hashtag -> exempt ('mention-or-tag')
 * 4. Pure emoji / symbols / punctuation (no letters or numbers) -> exempt ('symbol')
 * 5. Short proper nouns / version strings / tokens after stripping URLs (<= 10 chars) -> exempt ('short')
 * 6. Longer prose (> 10 chars after stripping URLs) -> counted ('prose')
 */
export function analyzePaste(input: PasteInput): PasteAnalysis {
  const trimmed = (input.text || '').trim();
  const hasMedia = Boolean(input.hasFiles || input.hasImage);

  // Any image/file attachment paste (including Finder/OS filename in text/plain) is exempt as media
  if (hasMedia) {
    return {
      exempt: true,
      reason: 'image',
      countedChars: 0,
      proseText: '',
    };
  }

  if (trimmed.length === 0) {
    return {
      exempt: true,
      reason: 'empty',
      countedChars: 0,
      proseText: '',
    };
  }

  const withoutUrls = stripUrls(trimmed);

  // Pure URL or multiple URLs
  if (withoutUrls.length === 0) {
    return {
      exempt: true,
      reason: 'url',
      countedChars: 0,
      proseText: '',
    };
  }

  // @username / #hashtag (single or space-separated)
  if (MENTION_OR_HASHTAG_PATTERN.test(withoutUrls)) {
    return {
      exempt: true,
      reason: 'mention-or-tag',
      countedChars: 0,
      proseText: '',
      detail: withoutUrls,
    };
  }

  // Pure emoji, symbols, or punctuation (no letters or digits) — do not persist raw text
  if (!HAS_LETTER_OR_DIGIT.test(withoutUrls)) {
    return {
      exempt: true,
      reason: 'symbol',
      countedChars: 0,
      proseText: '',
    };
  }

  // Short proper nouns, product names, version tags, etc. (<= 10 chars after stripping URLs)
  // Do not persist raw plaintext in local log
  const charCount = countVisibleChars(withoutUrls);
  if (charCount <= SHORT_PASTE_EXEMPT_MAX_CHARS) {
    return {
      exempt: true,
      reason: 'short',
      countedChars: 0,
      proseText: withoutUrls,
    };
  }

  return {
    exempt: false,
    reason: 'prose',
    countedChars: charCount,
    proseText: withoutUrls,
  };
}
