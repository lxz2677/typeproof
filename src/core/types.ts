export type Locale = 'zh' | 'en';
export type CardStyle = 'receipt' | 'ecg';
export type EcgTheme = 'dark' | 'light';

export interface KeystrokeEvent {
  /** Event timestamp in epoch ms */
  t: number;
  kind: 'key' | 'del' | 'paste';
  /** Optional intensity weight (e.g. pasted character count) */
  weight?: number;
}

export interface RhythmBin {
  type: number;
  del: number;
  paste: number;
}

export type PasteExemptReason = 'image' | 'url' | 'mention-or-tag' | 'short' | 'symbol';

export type KeyLogEntry =
  | { kind: 'key'; label: string }
  | { kind: 'del'; count: number }
  | { kind: 'commit'; text: string }
  | { kind: 'pause'; seconds: number }
  | { kind: 'paste'; chars: number }
  | { kind: 'paste-exempt'; reason: PasteExemptReason; detail?: string };

export interface ProofRecord {
  id: string;
  shortId: string;
  isLive: boolean;
  siteId: string;
  siteLabel: string;
  text: string;
  finalChars: number;
  startedAt: number;
  updatedAt: number;
  durationSec: number;
  keys: number;
  dels: number;
  pastedChars: number;
  maxPauseSec: number;
  /** Normalized 0..1 position of the longest pause on the timeline, or null */
  pausePos: number | null;
  bins: RhythmBin[];
  log: KeyLogEntry[];
}

export interface UserPreferences {
  /** null = auto-detect from navigator.language */
  lang: Locale | null;
  style: CardStyle;
  ecgTheme: EcgTheme;
}

export interface GetLiveDraftMessage {
  type: 'typeproof:get-live-draft';
}

export interface GetLiveDraftResponse {
  draft: ProofRecord | null;
}

export type RuntimeMessage = GetLiveDraftMessage;
