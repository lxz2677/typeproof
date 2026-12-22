import { describe, expect, it } from 'vitest';
import { analyzePaste, countVisibleChars, stripUrls } from './paste';

describe('paste analysis and exemption whitelist', () => {
  it('exempts pasted images and files even when OS attaches a filename in text/plain', () => {
    const emptyTextRes = analyzePaste({ text: '', hasFiles: true, hasImage: true });
    expect(emptyTextRes).toEqual({
      exempt: true,
      reason: 'image',
      countedChars: 0,
      proseText: '',
    });

    // macOS Finder / clipboard image paste often includes the filename as text/plain
    const filenameRes = analyzePaste({
      text: 'typeproof-receipt-live.png',
      hasFiles: true,
      hasImage: true,
    });
    expect(filenameRes).toEqual({
      exempt: true,
      reason: 'image',
      countedChars: 0,
      proseText: '',
    });
  });

  it('exempts pure http/https/www URLs and multiple URLs', () => {
    expect(analyzePaste({ text: 'https://github.com/lxz2677/typeproof' })).toMatchObject({
      exempt: true,
      reason: 'url',
      countedChars: 0,
    });
    expect(analyzePaste({ text: '  www.example.com/docs?a=1  ' })).toMatchObject({
      exempt: true,
      reason: 'url',
      countedChars: 0,
    });
    expect(
      analyzePaste({ text: 'https://x.com/foo https://example.org/bar' }),
    ).toMatchObject({
      exempt: true,
      reason: 'url',
      countedChars: 0,
    });
  });

  it('exempts @username and #hashtag tokens', () => {
    expect(analyzePaste({ text: '@lxz2677' })).toMatchObject({
      exempt: true,
      reason: 'mention-or-tag',
      countedChars: 0,
    });
    expect(analyzePaste({ text: '#buildinpublic #开源项目' })).toMatchObject({
      exempt: true,
      reason: 'mention-or-tag',
      countedChars: 0,
    });
  });

  it('exempts pure emojis and symbol strings of any length', () => {
    expect(analyzePaste({ text: '🚀' })).toMatchObject({
      exempt: true,
      reason: 'symbol',
      countedChars: 0,
    });
    expect(analyzePaste({ text: '🎉🎊🥳🎈🎁🎀🎂🍰🥂🍾🎆✨' })).toMatchObject({
      exempt: true,
      reason: 'symbol',
      countedChars: 0,
    });
    expect(analyzePaste({ text: '━━━━━━━━━━━━' })).toMatchObject({
      exempt: true,
      reason: 'symbol',
      countedChars: 0,
    });
  });

  it('exempts short proper nouns and version strings up to 10 chars', () => {
    expect(analyzePaste({ text: 'Typeproof' })).toMatchObject({
      exempt: true,
      reason: 'short',
      countedChars: 0,
    });
    expect(analyzePaste({ text: 'v0.1.0-rc1' })).toMatchObject({
      exempt: true,
      reason: 'short',
      countedChars: 0,
    });
    expect(analyzePaste({ text: '独立开发工具箱' })).toMatchObject({
      exempt: true,
      reason: 'short',
      countedChars: 0,
    });
  });

  it('strips embedded URLs before evaluating threshold and counting prose', () => {
    // Remaining text after stripping URL is <= 10 chars -> exempt
    const shortWithUrl = analyzePaste({
      text: '推荐这个工具 https://github.com/lxz2677/typeproof',
    });
    expect(shortWithUrl).toMatchObject({
      exempt: true,
      reason: 'short',
      countedChars: 0,
    });

    // Remaining text after stripping URL is > 10 chars -> count only remaining prose
    const longWithUrl = analyzePaste({
      text: '今天发布了一个开源浏览器插件用于生成纯手搓证明卡 https://github.com/lxz2677/typeproof',
    });
    expect(longWithUrl.exempt).toBe(false);
    expect(longWithUrl.reason).toBe('prose');
    expect(longWithUrl.countedChars).toBe(
      countVisibleChars('今天发布了一个开源浏览器插件用于生成纯手搓证明卡'),
    );
  });

  it('does not leak plaintext detail for short or symbol exempt pastes', () => {
    const shortRes = analyzePaste({ text: 'secret123' });
    expect(shortRes.exempt).toBe(true);
    expect(shortRes.reason).toBe('short');
    expect('detail' in shortRes ? shortRes.detail : undefined).toBeUndefined();

    const symRes = analyzePaste({ text: '🚀✨' });
    expect(symRes.exempt).toBe(true);
    expect(symRes.reason).toBe('symbol');
    expect('detail' in symRes ? symRes.detail : undefined).toBeUndefined();
  });

  it('strips URLs without swallowing Chinese prose attached with no space', () => {
    const text = 'https://github.com/lxz2677/typeproof，今天开源了一个记录手搓打字节奏的插件';
    const res = analyzePaste({ text });
    expect(res.exempt).toBe(false);
    expect(res.reason).toBe('prose');
    expect(res.proseText).toBe('，今天开源了一个记录手搓打字节奏的插件');
    expect(res.countedChars).toBe(countVisibleChars('，今天开源了一个记录手搓打字节奏的插件'));

    expect(stripUrls('https://x.com/test今天上线了')).toBe('今天上线了');
  });

  it('counts long English and CJK prose paste accurately using graphemes', () => {
    const prose = 'Shipping small tools beats building bloated systems 🚀';
    const res = analyzePaste({ text: prose });
    expect(res.exempt).toBe(false);
    expect(res.reason).toBe('prose');
    expect(res.countedChars).toBe(countVisibleChars(prose));
    expect(countVisibleChars('👨‍💻🚀')).toBe(2);
    expect(stripUrls('see www.a.com and https://b.io now')).toBe('see and now');
  });
});
