import {
  appendExemptPaste,
  appendKeyLog,
  appendPauseIfNeeded,
  formatKeyLabel,
  shouldIgnoreKeyEvent,
} from './keylog';
import { analyzePaste, countVisibleChars, type PasteInput } from './paste';
import {
  buildRhythmBins,
  computePausePosition,
  createShortId,
  DEFAULT_BIN_COUNT,
} from './stats';
import type { KeyLogEntry, KeystrokeEvent, ProofRecord } from './types';

const MAX_PENDING_SUBMIT_MS = 8000;
const MANUAL_DELETE_GRACE_MS = 450;

export interface SessionRecorderOptions {
  siteId: string;
  siteLabel: string;
  binCount?: number;
  onArchive?: (record: ProofRecord) => void;
}

interface EditorSessionState {
  startedAt: number | null;
  lastTime: number | null;
  lastKeydownTime: number | null;
  lastManualDeleteTime: number;
  maxPauseSec: number;
  maxPauseMidTime: number | null;
  keys: number;
  dels: number;
  pastedChars: number;
  events: KeystrokeEvent[];
  log: KeyLogEntry[];
  lastText: string;
  pendingSubmit: {
    snapshot: ProofRecord;
    at: number;
  } | null;
}

function createEmptySession(): EditorSessionState {
  return {
    startedAt: null,
    lastTime: null,
    lastKeydownTime: null,
    lastManualDeleteTime: 0,
    maxPauseSec: 0,
    maxPauseMidTime: null,
    keys: 0,
    dels: 0,
    pastedChars: 0,
    events: [],
    log: [],
    lastText: '',
    pendingSubmit: null,
  };
}

export class SessionRecorder<TEditor extends object = HTMLElement> {
  private readonly siteId: string;
  private readonly siteLabel: string;
  private readonly binCount: number;
  private readonly onArchive?: (record: ProofRecord) => void;

  private readonly sessions = new Map<TEditor, EditorSessionState>();
  private lastActiveEditor: TEditor | null = null;

  constructor(options: SessionRecorderOptions) {
    this.siteId = options.siteId;
    this.siteLabel = options.siteLabel;
    this.binCount = options.binCount ?? DEFAULT_BIN_COUNT;
    this.onArchive = options.onArchive;
  }

  private getOrCreate(editor: TEditor): EditorSessionState {
    let state = this.sessions.get(editor);
    if (!state) {
      state = createEmptySession();
      this.sessions.set(editor, state);
    }
    this.lastActiveEditor = editor;
    return state;
  }

  private noteActivity(state: EditorSessionState, now: number): void {
    if (state.lastTime !== null) {
      const gapSec = Math.round((now - state.lastTime) / 1000);
      appendPauseIfNeeded(state.log, gapSec);
      if (gapSec > state.maxPauseSec) {
        state.maxPauseSec = gapSec;
        state.maxPauseMidTime = Math.round((state.lastTime + now) / 2);
      }
    } else {
      state.startedAt = now;
    }
    state.lastTime = now;
  }

  recordKeydown(
    editor: TEditor,
    event: { key: string; code: string; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean },
    now: number = Date.now(),
  ): void {
    // Undo shortcut (Cmd+Z / Ctrl+Z): Draft.js may intercept via preventDefault without firing beforeinput
    if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'z') {
      this.recordManualDelete(editor, now);
      return;
    }

    if (shouldIgnoreKeyEvent(event)) return;
    const state = this.getOrCreate(editor);
    state.pendingSubmit = null;
    this.noteActivity(state, now);
    state.lastKeydownTime = now;

    state.keys += 1;
    if (event.key === 'Backspace' || event.key === 'Delete') {
      state.dels += 1;
      state.lastManualDeleteTime = now;
      state.events.push({ t: now, kind: 'del' });
      appendKeyLog(state.log, { kind: 'del', count: 1 });
    } else {
      state.events.push({ t: now, kind: 'key' });
      appendKeyLog(state.log, { kind: 'key', label: formatKeyLabel(event.key, event.code) });
    }
  }

  recordCompositionEnd(editor: TEditor, data: string, now: number = Date.now()): void {
    const text = (data || '').trim();
    if (!text) return;
    const state = this.getOrCreate(editor);
    state.pendingSubmit = null;
    this.noteActivity(state, now);

    // Handle direct composition commits without a preceding keydown (e.g. dictation / emoji panel)
    const hasRecentKeydown = state.lastKeydownTime !== null && now - state.lastKeydownTime <= 1500;
    if (state.keys === 0 || !hasRecentKeydown) {
      state.keys += 1;
      state.events.push({ t: now, kind: 'key' });
    }

    appendKeyLog(state.log, { kind: 'commit', text });
  }

  recordPaste(editor: TEditor, input: PasteInput, now: number = Date.now()): void {
    const analysis = analyzePaste(input);
    if (analysis.reason === 'empty') return;

    const state = this.getOrCreate(editor);
    state.pendingSubmit = null;
    this.noteActivity(state, now);

    if (analysis.exempt) {
      appendExemptPaste(state.log, analysis.reason, analysis.detail);
      return;
    }

    state.pastedChars += analysis.countedChars;
    state.events.push({ t: now, kind: 'paste', weight: analysis.countedChars });
    appendKeyLog(state.log, { kind: 'paste', chars: analysis.countedChars });
  }

  recordManualDelete(editor: TEditor, now: number = Date.now()): void {
    const state = this.sessions.get(editor);
    if (!state) return;
    state.lastManualDeleteTime = now;
  }

  syncText(editor: TEditor, rawText: string, now: number = Date.now()): ProofRecord | null {
    const state = this.sessions.get(editor);
    if (!state) return null;

    const text = rawText.trim();

    if (text.length === 0) {
      // Case 1: Explicit submit intent followed by editor clearing
      if (state.pendingSubmit && now - state.pendingSubmit.at <= MAX_PENDING_SUBMIT_MS) {
        return this.commitArchive(editor, state.pendingSubmit.snapshot);
      }

      // Case 2: Programmatic clear (no recent backspace/delete/cut/undo) after meaningful draft
      const wasMeaningful =
        state.lastText.length >= 2 && (state.keys >= 2 || state.pastedChars > 0);
      const recentManualDelete = now - state.lastManualDeleteTime <= MANUAL_DELETE_GRACE_MS;
      if (wasMeaningful && !recentManualDelete) {
        const snapshot = this.buildRecord(state, state.lastText, false, now);
        return this.commitArchive(editor, snapshot);
      }

      state.lastText = '';
      return null;
    }

    state.lastText = text;
    this.lastActiveEditor = editor;
    return null;
  }

  markSubmitIntent(
    editor: TEditor | null,
    currentText: string | null,
    now: number = Date.now(),
  ): void {
    const target = editor ?? this.lastActiveEditor;
    if (!target) return;
    const state = this.sessions.get(target);
    if (!state) return;

    const resolvedText = (currentText ?? state.lastText).trim();
    if (!resolvedText || (state.keys === 0 && state.pastedChars === 0)) return;

    state.lastText = resolvedText;
    state.pendingSubmit = {
      snapshot: this.buildRecord(state, resolvedText, false, now),
      at: now,
    };
  }

  handleEditorDisconnected(editor: TEditor, now: number = Date.now()): ProofRecord | null {
    const state = this.sessions.get(editor);
    if (!state) return null;

    let archived: ProofRecord | null = null;
    if (state.pendingSubmit && now - state.pendingSubmit.at <= MAX_PENDING_SUBMIT_MS) {
      archived = this.commitArchive(editor, state.pendingSubmit.snapshot);
    } else {
      this.sessions.delete(editor);
      if (this.lastActiveEditor === editor) {
        this.lastActiveEditor = null;
      }
    }
    return archived;
  }

  pruneDisconnected(isConnected: (editor: TEditor) => boolean, now: number = Date.now()): ProofRecord[] {
    const archived: ProofRecord[] = [];
    for (const editor of Array.from(this.sessions.keys())) {
      if (!isConnected(editor)) {
        const res = this.handleEditorDisconnected(editor, now);
        if (res) archived.push(res);
      }
    }
    return archived;
  }

  getLiveDraft(
    readText: (editor: TEditor) => string,
    isConnected: (editor: TEditor) => boolean,
    now: number = Date.now(),
  ): ProofRecord | null {
    // First try the most recently interacted editor
    if (this.lastActiveEditor && isConnected(this.lastActiveEditor)) {
      const candidate = this.tryBuildLiveFor(this.lastActiveEditor, readText, now);
      if (candidate) return candidate;
    }

    // Fallback to any other connected editor with recorded activity, newest first
    let bestEditor: TEditor | null = null;
    let bestTime = -1;
    for (const [editor, state] of this.sessions.entries()) {
      if (!isConnected(editor)) continue;
      if ((state.keys > 0 || state.pastedChars > 0) && (state.lastTime ?? 0) > bestTime) {
        const text = readText(editor).trim();
        if (text.length > 0) {
          bestTime = state.lastTime ?? 0;
          bestEditor = editor;
        }
      }
    }

    if (!bestEditor) return null;
    return this.tryBuildLiveFor(bestEditor, readText, now);
  }

  getTrackedEditors(): TEditor[] {
    return Array.from(this.sessions.keys());
  }

  hasTrackedEditors(): boolean {
    return this.sessions.size > 0;
  }

  private tryBuildLiveFor(
    editor: TEditor,
    readText: (editor: TEditor) => string,
    now: number,
  ): ProofRecord | null {
    const state = this.sessions.get(editor);
    if (!state || (state.keys === 0 && state.pastedChars === 0)) return null;
    const text = readText(editor).trim();
    if (!text) return null;
    state.lastText = text;
    return this.buildRecord(state, text, true, now);
  }

  private commitArchive(editor: TEditor, snapshot: ProofRecord): ProofRecord {
    this.sessions.delete(editor);
    if (this.lastActiveEditor === editor) {
      this.lastActiveEditor = null;
    }
    this.onArchive?.(snapshot);
    return snapshot;
  }

  private buildRecord(
    state: EditorSessionState,
    text: string,
    isLive: boolean,
    now: number,
  ): ProofRecord {
    const startedAt = state.startedAt ?? now;
    const endedAt = Math.max(startedAt, state.lastTime ?? now);
    const durationSec = Math.max(1, Math.round((endedAt - startedAt) / 1000));
    const bins = buildRhythmBins(state.events, startedAt, endedAt, this.binCount);
    const pausePos = computePausePosition(
      startedAt,
      endedAt,
      state.maxPauseSec,
      state.maxPauseMidTime,
    );

    const recordId = isLive
      ? 'live'
      : `rec_${endedAt}_${Math.random().toString(36).slice(2, 7)}`;

    return {
      id: recordId,
      shortId: isLive ? '#LIVE' : createShortId(this.siteId, endedAt),
      isLive,
      siteId: this.siteId,
      siteLabel: this.siteLabel,
      text,
      finalChars: countVisibleChars(text),
      startedAt,
      updatedAt: endedAt,
      durationSec,
      keys: state.keys,
      dels: state.dels,
      pastedChars: state.pastedChars,
      maxPauseSec: state.maxPauseSec,
      pausePos,
      bins,
      log: state.log.map((item) => ({ ...item })),
    };
  }
}
