// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { XAdapter } from './x';

describe('XAdapter DOM resolution, text extraction, and thread submission', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('resolves tweet editors from nested nodes and excludes DM and Search inputs', () => {
    document.body.innerHTML = `
      <div data-testid="tweetTextarea_0">
        <div class="public-DraftEditor-content" contenteditable="true" role="textbox">
          <div data-block="true"><span data-text="true">Hello X</span></div>
        </div>
      </div>
      <div data-testid="dmComposerTextInput">
        <div class="public-DraftEditor-content" contenteditable="true" role="textbox">
          <div data-block="true"><span data-text="true">Private DM</span></div>
        </div>
      </div>
      <div data-testid="SearchBox_Search_Input">
        <div contenteditable="true" role="textbox">search query</div>
      </div>
    `;

    const tweetSpan = document.querySelector('[data-testid="tweetTextarea_0"] span')!;
    const tweetEditable = document.querySelector(
      '[data-testid="tweetTextarea_0"] [contenteditable="true"]',
    );
    expect(XAdapter.resolveEditor(tweetSpan)).toBe(tweetEditable);
    expect(XAdapter.resolveEditor(tweetSpan.firstChild)).toBe(tweetEditable);

    const dmSpan = document.querySelector('[data-testid="dmComposerTextInput"] span')!;
    expect(XAdapter.resolveEditor(dmSpan)).toBeNull();

    const searchBox = document.querySelector('[data-testid="SearchBox_Search_Input"] [contenteditable]')!;
    expect(XAdapter.resolveEditor(searchBox)).toBeNull();
  });

  it('extracts multi-block Draft.js plain text while stripping zero-width characters', () => {
    document.body.innerHTML = `
      <div data-testid="tweetTextarea_0" contenteditable="true" role="textbox">
        <div data-block="true"><span>第一行\u200B内容</span></div>
        <div data-block="true"><br data-text="true" /></div>
        <div data-block="true"><span>第二行\u00A0测试\uFEFF</span></div>
      </div>
    `;

    const editor = document.querySelector('[data-testid="tweetTextarea_0"]') as HTMLElement;
    expect(XAdapter.readPlainText(editor)).toBe('第一行内容\n\n第二行 测试');
  });

  it('collects all non-empty editors in a Thread modal on Post all click and Cmd+Enter', () => {
    document.body.innerHTML = `
      <div role="dialog">
        <div class="thread-item">
          <div data-testid="tweetTextarea_0">
            <div contenteditable="true" role="textbox">
              <div data-block="true"><span>Thread tweet 1</span></div>
            </div>
          </div>
        </div>
        <div class="thread-item">
          <div data-testid="tweetTextarea_1">
            <div contenteditable="true" role="textbox">
              <div data-block="true"><span>Thread tweet 2</span></div>
            </div>
          </div>
        </div>
        <div class="thread-item">
          <div data-testid="tweetTextarea_2">
            <div contenteditable="true" role="textbox">
              <div data-block="true"><br data-text="true" /></div>
            </div>
          </div>
        </div>
        <div class="toolbar">
          <button data-testid="tweetButton"><span>Post all</span></button>
        </div>
      </div>
    `;

    const ed0 = document.querySelector('[data-testid="tweetTextarea_0"] [contenteditable="true"]') as HTMLElement;
    const ed1 = document.querySelector('[data-testid="tweetTextarea_1"] [contenteditable="true"]') as HTMLElement;
    const postBtnSpan = document.querySelector('[data-testid="tweetButton"] span') as HTMLElement;

    const events: Array<{ editors: HTMLElement[]; reason: string }> = [];
    const unsubscribe = XAdapter.observeSubmit(document, (ev) => events.push(ev));

    // Clicking Post all should capture both non-empty thread tweets and skip empty tweet 3
    postBtnSpan.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(events).toHaveLength(1);
    expect(events[0]?.reason).toBe('submit-click');
    expect(events[0]?.editors).toEqual([ed0, ed1]);

    // Pressing Cmd+Enter inside tweet 2 should also capture all non-empty thread tweets
    ed1.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }));
    expect(events).toHaveLength(2);
    expect(events[1]?.reason).toBe('submit-shortcut');
    expect(events[1]?.editors).toEqual([ed0, ed1]);

    // Disabled submit button must not fire
    const postBtn = document.querySelector('[data-testid="tweetButton"]') as HTMLButtonElement;
    postBtn.setAttribute('aria-disabled', 'true');
    postBtnSpan.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(events).toHaveLength(2);

    unsubscribe();
  });
});
