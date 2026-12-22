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
});
