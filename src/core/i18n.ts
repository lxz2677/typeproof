import type { KeyLogEntry, Locale } from './types';

export function detectBrowserLocale(language?: string): Locale {
  const lang = (language ?? (typeof navigator !== 'undefined' ? navigator.language : 'en') ?? 'en').toLowerCase();
  return lang.startsWith('zh') ? 'zh' : 'en';
}

export interface CopyBundle {
  // Receipt card
  rcBrand: string;
  rcSub: (siteLabel: string) => string;
  rcStripTitle: string;
  rcLegKey: string;
  rcLegDel: string;
  rkDur: string;
  rkKeys: string;
  rkDel: string;
  rkPaste: string;
  rkPause: string;
  charsFinal: (n: number) => string;
  pasteUnit: (n: number) => string;
  stampManual: string;
  stampMixed: (p: number) => string;

  // ECG card
  ecgBrand: string;
  ecgManual: string;
  ecgMixed: (p: number) => string;
  ecgLegIn: string;
  ecgLegDel: string;
  elDur: string;
  elKeys: string;
  elDel: string;
  elPaste: string;
  pauseTag: (s: number) => string;

  // Duration formatters
  durReceipt: (m: number, s: number) => string;
  durShort: (m: number, s: number) => string;

  // Popup UI
  styleReceipt: string;
  styleEcg: string;
  themeDark: string;
  themeLight: string;
  liveBadge: string;
  historyToggle: (count: number) => string;
  clearHistory: string;
  confirmClear: string;
  deleteItem: string;
  copyPng: string;
  copiedToast: string;
  copyFailed: string;
  downloadPng: string;
  downloadFailed: string;
  insTitle: string;
  insHint: string;
  insEmpty: string;
  emptyTitle: string;
  emptyDesc: string;
  emptyExcerpt: string;
  localPrivacyFooter: string;
}

export const COPY: Record<Locale, CopyBundle> = {
  zh: {
    rcBrand: '手搓凭证',
    rcSub: (siteLabel) => `本地输入记录 · ${siteLabel}`,
    rcStripTitle: '敲击节奏',
    rcLegKey: '敲击',
    rcLegDel: '删除',
    rkDur: '用时',
    rkKeys: '总敲击',
    rkDel: '退格修改',
    rkPaste: '粘贴字数',
    rkPause: '最长停顿',
    charsFinal: (n) => `成文 ${n} 字`,
    pasteUnit: (n) => `${n} 字`,
    stampManual: '100% 纯手搓',
    stampMixed: (p) => `含 ${p}% 粘贴`,

    ecgBrand: '打字心电图',
    ecgManual: '100% 纯手搓',
    ecgMixed: (p) => `粘贴占比 ${p}%`,
    ecgLegIn: '输入',
    ecgLegDel: '删除',
    elDur: '耗时',
    elKeys: '敲击',
    elDel: '退格',
    elPaste: '粘贴字',
    pauseTag: (s) => `停顿 ${s}s`,

    durReceipt: (m, s) => (m > 0 ? `${m}分${String(s).padStart(2, '0')}秒` : `${s}秒`),
    durShort: (m, s) => (m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`),

    styleReceipt: '热敏小票',
    styleEcg: '心电图',
    themeDark: '深色',
    themeLight: '浅色',
    liveBadge: '实时草稿',
    historyToggle: (count) => `历史 (${count})`,
    clearHistory: '清空历史',
    confirmClear: '确认清空？',
    deleteItem: '删除',
    copyPng: '复制图片',
    copiedToast: '已复制，回 X 框 ⌘V 粘贴',
    copyFailed: '复制失败，请使用下载',
    downloadPng: '下载 PNG',
    downloadFailed: '下载失败，请重试',
    insTitle: '本地按键明细（仅自己可见）',
    insHint: '不会印在导出图上',
    insEmpty: '暂无按键明细。',
    emptyTitle: '在 X 开始敲字即可自动记录',
    emptyDesc: '打开 x.com 任意发推或回复框开始输入，无需发推就能点开这里复制手搓证明卡。',
    emptyExcerpt: '（等待输入内容……）',
    localPrivacyFooter: '所有记录仅存本地浏览器，不上传任何内容',
  },
  en: {
    rcBrand: 'KEYSTROKE RECEIPT',
    rcSub: (siteLabel) => `LOCAL COMPOSER PROOF · ${siteLabel}`,
    rcStripTitle: 'TYPING RHYTHM',
    rcLegKey: 'KEY',
    rcLegDel: 'DEL',
    rkDur: 'DURATION',
    rkKeys: 'KEYSTROKES',
    rkDel: 'BACKSPACE',
    rkPaste: 'PASTED',
    rkPause: 'MAX PAUSE',
    charsFinal: (n) => `${n} chars final`,
    pasteUnit: (n) => `${n} chars`,
    stampManual: '100% HAND-TYPED',
    stampMixed: (p) => `${p}% PASTED`,

    ecgBrand: 'TYPING ECG',
    ecgManual: '100% MANUAL',
    ecgMixed: (p) => `PASTED ${p}%`,
    ecgLegIn: 'Type',
    ecgLegDel: 'Delete',
    elDur: 'Duration',
    elKeys: 'Keys',
    elDel: 'Backspace',
    elPaste: 'Pasted',
    pauseTag: (s) => `PAUSE ${s}s`,

    durReceipt: (m, s) => (m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`),
    durShort: (m, s) => (m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`),

    styleReceipt: 'Receipt',
    styleEcg: 'Typing ECG',
    themeDark: 'Dark',
    themeLight: 'Light',
    liveBadge: 'Live Draft',
    historyToggle: (count) => `History (${count})`,
    clearHistory: 'Clear all',
    confirmClear: 'Confirm clear?',
    deleteItem: 'Delete',
    copyPng: 'Copy PNG',
    copiedToast: 'Copied! Paste into X',
    copyFailed: 'Copy failed — download instead',
    downloadPng: 'Download PNG',
    downloadFailed: 'Download failed',
    insTitle: 'Local Keystroke Log (Private)',
    insHint: 'Never printed on PNG',
    insEmpty: 'No keystrokes recorded yet.',
    emptyTitle: 'Start typing on X to record',
    emptyDesc: 'Type in any composer or reply box on x.com — open this popup anytime before or after posting to copy your proof card.',
    emptyExcerpt: '(Waiting for text...)',
    localPrivacyFooter: 'Stored locally in your browser · Never uploaded',
  },
};

export function formatKeyLogEntry(entry: KeyLogEntry, locale: Locale): { text: string; tone: 'normal' | 'del' | 'commit' | 'pause' | 'paste' } {
  switch (entry.kind) {
    case 'key':
      return { text: entry.label, tone: 'normal' };
    case 'del':
      return { text: entry.count > 1 ? `⌫ ×${entry.count}` : '⌫', tone: 'del' };
    case 'commit':
      return { text: `「${entry.text}」`, tone: 'commit' };
    case 'pause':
      return { text: `⏸ ${entry.seconds}s`, tone: 'pause' };
    case 'paste':
      return {
        text: locale === 'zh' ? `⌘V +${entry.chars} 字` : `⌘V +${entry.chars} chars`,
        tone: 'paste',
      };
    case 'paste-exempt': {
      if (entry.reason === 'image') {
        return {
          text: locale === 'zh' ? '⌘V 图片（已豁免）' : '⌘V Image (exempt)',
          tone: 'pause',
        };
      }
      if (entry.reason === 'url') {
        return {
          text: locale === 'zh' ? '⌘V 链接（已豁免）' : '⌘V URL (exempt)',
          tone: 'pause',
        };
      }
      if (entry.reason === 'mention-or-tag') {
        const tag = entry.detail ? `${entry.detail} ` : '';
        return {
          text: locale === 'zh' ? `⌘V ${tag}（已豁免）`.replace(' （', '（') : `⌘V ${tag}(exempt)`,
          tone: 'pause',
        };
      }
      if (entry.reason === 'symbol') {
        return {
          text: locale === 'zh' ? '⌘V 表情/符号（已豁免）' : '⌘V Symbol (exempt)',
          tone: 'pause',
        };
      }
      return {
        text: locale === 'zh' ? '⌘V 短词（已豁免）' : '⌘V Short (exempt)',
        tone: 'pause',
      };
    }
  }
}
