import { describe, expect, it } from 'vitest';
import { SessionRecorder } from './session';
import type { ProofRecord } from './types';

interface FakeEditor {
  id: string;
  text: string;
  connected: boolean;
}

describe('SessionRecorder multi-editor lifecycle and archiving', () => {
  it('tracks live draft across multiple editors and picks the most recently typed one', () => {
    const recorder = new SessionRecorder<FakeEditor>({
      siteId: 'x',
      siteLabel: 'X.COM',
    });

    const edA: FakeEditor = { id: 'main', text: 'First draft', connected: true };
    const edB: FakeEditor = { id: 'reply', text: 'Reply draft', connected: true };

    recorder.recordKeydown(edA, { key: 'a', code: 'KeyA' }, 1000);
    recorder.syncText(edA, edA.text, 1000);

    recorder.recordKeydown(edB, { key: 'b', code: 'KeyB' }, 2000);
    recorder.recordKeydown(edB, { key: 'Backspace', code: 'Backspace' }, 2200);
    recorder.syncText(edB, edB.text, 2200);

    const live = recorder.getLiveDraft(
      (ed) => ed.text,
      (ed) => ed.connected,
      2500,
    );
    expect(live).not.toBeNull();
    expect(live?.isLive).toBe(true);
    expect(live?.shortId).toBe('#LIVE');
    expect(live?.text).toBe('Reply draft');
    expect(live?.keys).toBe(2);
    expect(live?.dels).toBe(1);
  });

  it('exempts image paste back into X composer without inflating pastedChars', () => {
    const recorder = new SessionRecorder<FakeEditor>({
      siteId: 'x',
      siteLabel: 'X.COM',
    });
    const ed: FakeEditor = { id: 'main', text: '纯手搓推文内容', connected: true };

    recorder.recordKeydown(ed, { key: 'Process', code: 'KeyC' }, 1000);
    recorder.recordCompositionEnd(ed, '纯手搓推文内容', 1500);
    // User copies proof PNG and pastes it into the tweet box
    recorder.recordPaste(ed, { text: '', hasFiles: true, hasImage: true }, 5000);
    recorder.syncText(ed, ed.text, 5000);

    const live = recorder.getLiveDraft(
      (e) => e.text,
      (e) => e.connected,
      5100,
    );
    expect(live?.pastedChars).toBe(0);
    expect(live?.log.some((entry) => entry.kind === 'paste-exempt' && entry.reason === 'image')).toBe(
      true,
    );
  });

  it('archives exactly once when submit intent is followed by clear or modal unmount', () => {
    const archived: ProofRecord[] = [];
    const recorder = new SessionRecorder<FakeEditor>({
      siteId: 'x',
      siteLabel: 'X.COM',
      onArchive: (rec) => archived.push(rec),
    });

    const modalEd: FakeEditor = { id: 'modal', text: 'Hello world from X', connected: true };
    recorder.recordKeydown(modalEd, { key: 'h', code: 'KeyH' }, 1000);
    recorder.recordKeydown(modalEd, { key: 'i', code: 'KeyI' }, 14_000);
    recorder.syncText(modalEd, modalEd.text, 14_000);

    // Click Post button -> modal unmounts
    recorder.markSubmitIntent(modalEd, modalEd.text, 15_000);
    modalEd.connected = false;
    recorder.handleEditorDisconnected(modalEd, 15_200);
    // Repeated disconnect call must not double-archive
    recorder.handleEditorDisconnected(modalEd, 15_300);

    expect(archived).toHaveLength(1);
    expect(archived[0]?.isLive).toBe(false);
    expect(archived[0]?.text).toBe('Hello world from X');
    expect(archived[0]?.maxPauseSec).toBe(13);
    expect(archived[0]?.pausePos).not.toBeNull();
  });

  it('does not archive when user cancels a modal or manually deletes everything', () => {
    const archived: ProofRecord[] = [];
    const recorder = new SessionRecorder<FakeEditor>({
      siteId: 'x',
      siteLabel: 'X.COM',
      onArchive: (rec) => archived.push(rec),
    });

    // Cancelled modal (disconnected without submit intent)
    const modalEd: FakeEditor = { id: 'modal', text: 'Discarded draft', connected: true };
    recorder.recordKeydown(modalEd, { key: 'a', code: 'KeyA' }, 1000);
    recorder.recordKeydown(modalEd, { key: 'b', code: 'KeyB' }, 1200);
    recorder.syncText(modalEd, modalEd.text, 1200);
    modalEd.connected = false;
    recorder.handleEditorDisconnected(modalEd, 2000);
    expect(archived).toHaveLength(0);

    // Inline editor manually cleared with Backspace
    const inlineEd: FakeEditor = { id: 'inline', text: 'Rewrite me', connected: true };
    recorder.recordKeydown(inlineEd, { key: 'a', code: 'KeyA' }, 3000);
    recorder.recordKeydown(inlineEd, { key: 'b', code: 'KeyB' }, 3100);
    recorder.syncText(inlineEd, inlineEd.text, 3100);
    recorder.recordKeydown(inlineEd, { key: 'Backspace', code: 'Backspace' }, 3500);
    inlineEd.text = '';
    recorder.syncText(inlineEd, '', 3600);
    expect(archived).toHaveLength(0);

    // macOS Cmd+Backspace line delete to empty must not falsely archive
    const cmdDelEd: FakeEditor = { id: 'cmd-del', text: 'Delete entire line', connected: true };
    recorder.recordKeydown(cmdDelEd, { key: 'a', code: 'KeyA' }, 4000);
    recorder.recordKeydown(cmdDelEd, { key: 'b', code: 'KeyB' }, 4100);
    recorder.syncText(cmdDelEd, cmdDelEd.text, 4100);
    recorder.recordKeydown(cmdDelEd, { key: 'Backspace', code: 'Backspace', metaKey: true }, 4500);
    cmdDelEd.text = '';
    recorder.syncText(cmdDelEd, '', 4600);
    expect(archived).toHaveLength(0);

    // macOS Option+Backspace word delete to empty must not falsely archive
    const optDelEd: FakeEditor = { id: 'opt-del', text: 'word', connected: true };
    recorder.recordKeydown(optDelEd, { key: 'w', code: 'KeyW' }, 5000);
    recorder.recordKeydown(optDelEd, { key: 'o', code: 'KeyO' }, 5100);
    recorder.syncText(optDelEd, optDelEd.text, 5100);
    recorder.recordKeydown(optDelEd, { key: 'Backspace', code: 'Backspace', altKey: true }, 5500);
    optDelEd.text = '';
    recorder.syncText(optDelEd, '', 5600);
    expect(archived).toHaveLength(0);

    // Cmd+Z / Ctrl+Z / beforeinput historyUndo to empty must not falsely archive
    const undoEd: FakeEditor = { id: 'undo', text: 'Undo entire draft', connected: true };
    recorder.recordKeydown(undoEd, { key: 'a', code: 'KeyA' }, 6000);
    recorder.recordKeydown(undoEd, { key: 'b', code: 'KeyB' }, 6100);
    recorder.syncText(undoEd, undoEd.text, 6100);
    recorder.recordKeydown(undoEd, { key: 'z', code: 'KeyZ', metaKey: true }, 6500);
    undoEd.text = '';
    recorder.syncText(undoEd, '', 6600);
    expect(archived).toHaveLength(0);

    const beforeInputUndoEd: FakeEditor = { id: 'bi-undo', text: 'Undo via menu', connected: true };
    recorder.recordKeydown(beforeInputUndoEd, { key: 'a', code: 'KeyA' }, 7000);
    recorder.recordKeydown(beforeInputUndoEd, { key: 'b', code: 'KeyB' }, 7100);
    recorder.syncText(beforeInputUndoEd, beforeInputUndoEd.text, 7100);
    recorder.recordManualDelete(beforeInputUndoEd, 7500);
    beforeInputUndoEd.text = '';
    recorder.syncText(beforeInputUndoEd, '', 7600);
    expect(archived).toHaveLength(0);
  });

  it('produces a valid live draft and records pauses on compositionend without preceding keydown', () => {
    const recorder = new SessionRecorder<FakeEditor>({
      siteId: 'x',
      siteLabel: 'X.COM',
    });

    const ed: FakeEditor = { id: 'ime', text: '语音直接上屏', connected: true };
    recorder.recordCompositionEnd(ed, '语音直接上屏', 1000);
    ed.text = '语音直接上屏，停顿后继续';
    recorder.recordCompositionEnd(ed, '，停顿后继续', 16_000);
    recorder.syncText(ed, ed.text, 16_000);

    const live = recorder.getLiveDraft(
      (e) => e.text,
      (e) => e.connected,
      16_100,
    );
    expect(live).not.toBeNull();
    expect(live?.keys).toBeGreaterThanOrEqual(2);
    expect(live?.maxPauseSec).toBe(15);
    expect(live?.pausePos).not.toBeNull();
    expect(live?.log.some((entry) => entry.kind === 'pause' && entry.seconds === 15)).toBe(true);
    expect(live?.log.some((entry) => entry.kind === 'commit' && entry.text === '语音直接上屏')).toBe(
      true,
    );
  });

  it('archives inline editor when cleared programmatically without recent backspace/cut', () => {
    const archived: ProofRecord[] = [];
    const recorder = new SessionRecorder<FakeEditor>({
      siteId: 'x',
      siteLabel: 'X.COM',
      onArchive: (rec) => archived.push(rec),
    });

    const inlineEd: FakeEditor = { id: 'inline', text: 'Posted inline tweet', connected: true };
    recorder.recordKeydown(inlineEd, { key: 'a', code: 'KeyA' }, 1000);
    recorder.recordKeydown(inlineEd, { key: 'b', code: 'KeyB' }, 1200);
    recorder.syncText(inlineEd, inlineEd.text, 1200);

    // 1 second later X clears the inline box after posting
    inlineEd.text = '';
    recorder.syncText(inlineEd, '', 2200);

    expect(archived).toHaveLength(1);
    expect(archived[0]?.text).toBe('Posted inline tweet');
  });

  it('resets session cleanly after manual delete-to-empty so next draft never mixes with old draft', () => {
    const archived: ProofRecord[] = [];
    const recorder = new SessionRecorder<FakeEditor>({
      siteId: 'x',
      siteLabel: 'X.COM',
      onArchive: (rec) => archived.push(rec),
    });

    const ed: FakeEditor = { id: 'home', text: '旧草稿内容', connected: true };

    // Draft 1
    recorder.recordCompositionStart(ed);
    recorder.recordKeydown(ed, { key: 'Process', code: 'KeyJ', isComposing: true }, 1000);
    recorder.recordKeydown(ed, { key: 'Process', code: 'KeyI', isComposing: true }, 1100);
    recorder.recordCompositionEnd(ed, '旧草稿内容', 1500);
    recorder.syncText(ed, ed.text, 1500);

    // User clears everything manually (Cmd+A + Backspace)
    recorder.recordKeydown(ed, { key: 'Backspace', code: 'Backspace', isComposing: false }, 2000);
    ed.text = '';
    recorder.syncText(ed, '', 2050);

    expect(archived).toHaveLength(0);
    expect(recorder.hasSession(ed)).toBe(false);

    // Extra Backspace taps on already-empty composer must not create a phantom session
    recorder.recordKeydown(ed, { key: 'Backspace', code: 'Backspace', isComposing: false }, 2200);
    expect(recorder.hasSession(ed)).toBe(false);

    // 30 seconds later, user writes a brand new tweet in the same composer
    ed.text = '全新推文';
    recorder.recordCompositionStart(ed);
    recorder.recordKeydown(ed, { key: 'Process', code: 'KeyQ', isComposing: true }, 32_000);
    recorder.recordKeydown(ed, { key: 'Process', code: 'KeyU', isComposing: true }, 32_100);
    recorder.recordCompositionEnd(ed, '全新推文', 32_400);
    recorder.syncText(ed, ed.text, 32_400);

    const live = recorder.getLiveDraft(
      (e) => e.text,
      (e) => e.connected,
      32_500,
    );
    expect(live).not.toBeNull();
    expect(live?.text).toBe('全新推文');
    expect(live?.startedAt).toBe(32_000);
    expect(live?.keys).toBe(2);
    expect(live?.dels).toBe(0);
    expect(live?.maxPauseSec).toBe(0);
    expect(live?.log).toEqual([{ kind: 'commit', text: '全新推文' }]);
  });

  it('keeps two consecutive tweets in a reused inline editor completely isolated', () => {
    const archived: ProofRecord[] = [];
    const recorder = new SessionRecorder<FakeEditor>({
      siteId: 'x',
      siteLabel: 'X.COM',
      onArchive: (rec) => archived.push(rec),
    });

    const ed: FakeEditor = { id: 'home', text: 'First tweet', connected: true };
    for (const [idx, ch] of Array.from('First').entries()) {
      recorder.recordKeydown(ed, { key: ch, code: `Key${ch.toUpperCase()}`, isComposing: false }, 1000 + idx * 50);
    }
    recorder.syncText(ed, ed.text, 1300);
    recorder.markSubmitIntent(ed, ed.text, 1500);

    // X clears the same editor DOM node after posting
    ed.text = '';
    recorder.syncText(ed, '', 1800);
    expect(archived).toHaveLength(1);
    expect(archived[0]?.text).toBe('First tweet');
    expect(archived[0]?.log).toEqual([{ kind: 'key', label: 'First' }]);

    // User writes Tweet 2 in the exact same DOM node
    ed.text = 'Second';
    for (const [idx, ch] of Array.from('Second').entries()) {
      recorder.recordKeydown(ed, { key: ch, code: `Key${ch.toUpperCase()}`, isComposing: false }, 5000 + idx * 50);
    }
    recorder.syncText(ed, ed.text, 5400);

    const live = recorder.getLiveDraft(
      (e) => e.text,
      (e) => e.connected,
      5500,
    );
    expect(live?.text).toBe('Second');
    expect(live?.keys).toBe(6);
    expect(live?.log).toEqual([{ kind: 'key', label: 'Second' }]);
  });

  it('keeps Chinese IME keylog clean while counting all physical keystrokes and real deletions', () => {
    const recorder = new SessionRecorder<FakeEditor>({
      siteId: 'x',
      siteLabel: 'X.COM',
    });

    const ed: FakeEditor = { id: 'home', text: '', connected: true };

    // First key in macOS Chrome IME often fires Process with isComposing: false before compositionstart
    recorder.recordKeydown(ed, { key: 'Process', code: 'KeyJ', isComposing: false }, 1000);
    recorder.recordCompositionStart(ed);
    recorder.syncText(ed, '', 1020); // transient empty during composition must NOT reset
    recorder.recordKeydown(ed, { key: 'Process', code: 'KeyI', isComposing: true }, 1080);
    recorder.recordKeydown(ed, { key: 'Process', code: 'KeyN', isComposing: true }, 1140);
    // Mistype in pinyin bar and delete inside IME (both Process/Backspace and Backspace+isComposing)
    recorder.recordKeydown(ed, { key: 'Process', code: 'Backspace', isComposing: true }, 1200);
    recorder.recordKeydown(ed, { key: 'Backspace', code: 'Backspace', isComposing: true }, 1240);
    recorder.recordKeydown(ed, { key: 'Process', code: 'KeyN', isComposing: true }, 1300);
    recorder.recordKeydown(ed, { key: 'Process', code: 'Space', isComposing: true }, 1360);
    recorder.recordCompositionEnd(ed, '今天天气', 1400);
    ed.text = '今天天气';
    recorder.syncText(ed, ed.text, 1410);

    // Real post-commit Backspace x2 deleting '天气' (partial delete must NOT reset session)
    recorder.recordKeydown(ed, { key: 'Backspace', code: 'Backspace', isComposing: false }, 2000);
    recorder.recordKeydown(ed, { key: 'Backspace', code: 'Backspace', isComposing: false }, 2100);
    ed.text = '今天';
    recorder.syncText(ed, ed.text, 2120);

    // Pause 5 seconds, then type '心情不错' in IME
    recorder.recordKeydown(ed, { key: 'Process', code: 'KeyX', isComposing: false }, 7100);
    recorder.recordCompositionStart(ed);
    recorder.recordKeydown(ed, { key: 'Process', code: 'Space', isComposing: true }, 7200);
    recorder.recordCompositionEnd(ed, '心情不错', 7250);
    ed.text = '今天心情不错';
    recorder.syncText(ed, ed.text, 7260);

    // Chinese punctuation sent via Process keydown + beforeinput(insertText) without compositionend
    recorder.recordKeydown(ed, { key: 'Process', code: 'Comma', isComposing: false }, 7400);
    recorder.recordDirectTextInsert(ed, '，', 7405);
    ed.text = '今天心情不错，';
    recorder.syncText(ed, ed.text, 7410);

    // English word with normal keydowns (followed by redundant beforeinput insertText that must dedupe)
    for (const [idx, ch] of Array.from('OK').entries()) {
      const t = 7600 + idx * 60;
      recorder.recordKeydown(ed, { key: ch, code: `Key${ch}`, isComposing: false }, t);
      recorder.recordDirectTextInsert(ed, ch, t + 2);
    }
    // Direct emoji insert via macOS emoji panel without keydown
    recorder.recordDirectTextInsert(ed, '🔥', 8000);
    ed.text = '今天心情不错，OK🔥';
    recorder.syncText(ed, ed.text, 8010);

    const live = recorder.getLiveDraft(
      (e) => e.text,
      (e) => e.connected,
      8100,
    );
    expect(live).not.toBeNull();
    // Physical keys: 7 (first word) + 2 (real del) + 2 (second word) + 1 (comma) + 2 (OK) + 1 (emoji) = 15
    expect(live?.keys).toBe(15);
    // Only the 2 real post-commit Backspaces count as dels (not IME pinyin deletes)
    expect(live?.dels).toBe(2);
    expect(live?.log).toEqual([
      { kind: 'commit', text: '今天天气' },
      { kind: 'del', count: 2 },
      { kind: 'pause', seconds: 5 },
      { kind: 'commit', text: '心情不错' },
      { kind: 'commit', text: '，' },
      { kind: 'key', label: 'OK' },
      { kind: 'commit', text: '🔥' },
    ]);
  });

  it('does not falsely archive or leave dirty state when IME composition is cancelled on empty editor', () => {
    const archived: ProofRecord[] = [];
    const recorder = new SessionRecorder<FakeEditor>({
      siteId: 'x',
      siteLabel: 'X.COM',
      onArchive: (rec) => archived.push(rec),
    });

    const ed: FakeEditor = { id: 'home', text: '', connected: true };
    recorder.recordKeydown(ed, { key: 'Process', code: 'KeyN', isComposing: false }, 1000);
    recorder.recordCompositionStart(ed);
    recorder.recordKeydown(ed, { key: 'Process', code: 'KeyI', isComposing: true }, 1050);
    recorder.recordKeydown(ed, { key: 'Process', code: 'KeyH', isComposing: true }, 1100);
    // Browser shows uncommitted preedit text in DOM during composition
    recorder.syncText(ed, 'ni h', 1120);
    // User presses Escape to cancel composition -> compositionend('') and DOM clears
    recorder.recordCompositionEnd(ed, '', 1200);
    recorder.syncText(ed, '', 1210);

    expect(archived).toHaveLength(0);
    expect(recorder.hasSession(ed)).toBe(false);
  });

  it('preserves Chinese punctuation or emoji inserted within 50ms of English keydown or IME commit', () => {
    const recorder = new SessionRecorder<FakeEditor>({
      siteId: 'x',
      siteLabel: 'X.COM',
    });

    const ed: FakeEditor = { id: 'fast', text: '', connected: true };

    // Type 'A' directly, then within 15ms press Chinese comma (Process + beforeinput insertText)
    recorder.recordKeydown(ed, { key: 'A', code: 'KeyA', isComposing: false }, 1000);
    recorder.recordDirectTextInsert(ed, 'A', 1002); // redundant browser insertText -> deduped
    recorder.recordKeydown(ed, { key: 'Process', code: 'Comma', isComposing: false }, 1015);
    recorder.recordDirectTextInsert(ed, '，', 1018); // within 50ms of 'A', different text -> MUST keep

    // Commit Chinese word, then within 20ms insert '。' and '🔥'
    recorder.recordCompositionStart(ed);
    recorder.recordKeydown(ed, { key: 'Process', code: 'KeyH', isComposing: true }, 1200);
    recorder.recordCompositionEnd(ed, '好', 1250);
    recorder.recordDirectTextInsert(ed, '好', 1255); // redundant insertText matching commit -> deduped
    recorder.recordKeydown(ed, { key: 'Process', code: 'Period', isComposing: false }, 1270);
    recorder.recordDirectTextInsert(ed, '。', 1272); // within 50ms of '好', different text -> MUST keep
    recorder.recordDirectTextInsert(ed, '🔥', 1290); // within 50ms of '好', emoji -> MUST keep

    ed.text = 'A，好。🔥';
    recorder.syncText(ed, ed.text, 1300);

    const live = recorder.getLiveDraft(
      (e) => e.text,
      (e) => e.connected,
      1350,
    );
    expect(live).not.toBeNull();
    // Physical keys: A(1) + Comma(1) + KeyH(1) + Period(1) + emoji(1) = 5
    expect(live?.keys).toBe(5);
    expect(live?.log).toEqual([
      { kind: 'key', label: 'A' },
      { kind: 'commit', text: '，' },
      { kind: 'commit', text: '好' },
      { kind: 'commit', text: '。' },
      { kind: 'commit', text: '🔥' },
    ]);
  });

  it('does not leave phantom sessions from stray Space/Enter, Process+control, or Process+Backspace on empty editor', () => {
    const recorder = new SessionRecorder<FakeEditor>({
      siteId: 'x',
      siteLabel: 'X.COM',
    });

    const ed: FakeEditor = { id: 'empty-box', text: '', connected: true };

    // Process + control/delete keys on empty editor must not start a session at all
    recorder.recordKeydown(ed, { key: 'Process', code: 'Escape', isComposing: false }, 1000);
    recorder.recordKeydown(ed, { key: 'Process', code: 'ArrowDown', isComposing: false }, 1050);
    recorder.recordKeydown(ed, { key: 'Process', code: 'Backspace', isComposing: false }, 1100);
    recorder.recordKeydown(ed, { key: 'Process', code: 'Delete', isComposing: false }, 1150);
    expect(recorder.hasSession(ed)).toBe(false);

    // Stray Space/Enter in an empty editor -> stays empty past 500ms -> discarded on syncText
    recorder.recordKeydown(ed, { key: ' ', code: 'Space', isComposing: false }, 2000);
    recorder.syncText(ed, '', 2010); // within 500ms grace window
    expect(recorder.hasSession(ed)).toBe(true);
    recorder.syncText(ed, '', 2600); // > 500ms later, still empty -> discarded
    expect(recorder.hasSession(ed)).toBe(false);

    // Real tweet typed 30s later starts completely fresh with no stale Space or 30s pause
    for (const [idx, ch] of Array.from('Spaces').entries()) {
      recorder.recordKeydown(ed, { key: ch, code: `Key${ch.toUpperCase()}`, isComposing: false }, 32_000 + idx * 40);
    }
    ed.text = 'Spaces';
    recorder.syncText(ed, ed.text, 32_300);

    const live = recorder.getLiveDraft(
      (e) => e.text,
      (e) => e.connected,
      32_400,
    );
    expect(live).not.toBeNull();
    expect(live?.startedAt).toBe(32_000);
    expect(live?.maxPauseSec).toBe(0);
    expect(live?.keys).toBe(6);
    expect(live?.log).toEqual([{ kind: 'key', label: 'Spaces' }]);
  });
});
