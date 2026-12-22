import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { XAdapter } from './adapters/x';
import { COPY } from './core/i18n';
import wxtConfig from '../wxt.config';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

describe('manifest permissions and security regressions', () => {
  it('requests only storage permission with zero unnecessary host_permissions', () => {
    const manifest = (wxtConfig as { manifest?: Record<string, unknown> }).manifest;
    expect(manifest).toBeDefined();
    expect(manifest?.permissions).toEqual(['storage']);
    expect(manifest?.host_permissions).toBeUndefined();
  });

  it('matches only x.com and twitter.com hosts in XAdapter', () => {
    expect(XAdapter.matchPatterns).toEqual(['https://x.com/*', 'https://twitter.com/*']);

    expect(XAdapter.matchesUrl('https://x.com/home')).toBe(true);
    expect(XAdapter.matchesUrl('https://x.com/compose/post')).toBe(true);
    expect(XAdapter.matchesUrl('https://mobile.x.com/home')).toBe(true);
    expect(XAdapter.matchesUrl('https://twitter.com/user/status/123')).toBe(true);

    expect(XAdapter.matchesUrl('https://example.com')).toBe(false);
    expect(XAdapter.matchesUrl('https://x.com.evil.example/home')).toBe(false);
    expect(XAdapter.matchesUrl('https://notx.com/home')).toBe(false);
    expect(XAdapter.matchesUrl('javascript:alert(1)')).toBe(false);
  });

  it('keeps built chrome-mv3 manifest strictly scoped when present', () => {
    const builtManifestPath = path.join(ROOT_DIR, '.output', 'chrome-mv3', 'manifest.json');
    if (!fs.existsSync(builtManifestPath)) return;

    const built = JSON.parse(fs.readFileSync(builtManifestPath, 'utf8')) as {
      manifest_version: number;
      permissions?: string[];
      host_permissions?: string[];
      content_scripts?: Array<{ matches?: string[] }>;
    };

    expect(built.manifest_version).toBe(3);
    expect(built.permissions).toEqual(['storage']);
    expect(built.host_permissions).toBeUndefined();

    const matches = (built.content_scripts ?? []).flatMap((cs) => cs.matches ?? []).sort();
    expect(matches).toEqual(['https://twitter.com/*', 'https://x.com/*']);
  });

  it('never prints NO CLOUD / LOCAL ONLY / 仅存本地 on exported card copy', () => {
    const forbidden = [/no\s+cloud/i, /local\s+only/i, /仅存本地/];
    const cardFields: string[] = [
      COPY.zh.rcBrand,
      COPY.zh.rcSub('X.COM'),
      COPY.zh.rcStripTitle,
      COPY.zh.charsFinal(120),
      COPY.zh.stampManual,
      COPY.zh.stampMixed(15),
      COPY.zh.ecgBrand,
      COPY.zh.ecgManual,
      COPY.zh.ecgMixed(15),
      COPY.en.rcBrand,
      COPY.en.rcSub('X.COM'),
      COPY.en.rcStripTitle,
      COPY.en.charsFinal(120),
      COPY.en.stampManual,
      COPY.en.stampMixed(15),
      COPY.en.ecgBrand,
      COPY.en.ecgManual,
      COPY.en.ecgMixed(15),
    ];

    for (const text of cardFields) {
      for (const pattern of forbidden) {
        expect(text).not.toMatch(pattern);
      }
    }
  });

  it('keeps popup UI free of live status dots, redundant inspector hints, and privacy footer', () => {
    expect(COPY.zh.insTitle).toBe('按键明细');
    expect(COPY.en.insTitle).toBe('Keystrokes');
    expect('insHint' in COPY.zh).toBe(false);
    expect('insHint' in COPY.en).toBe(false);
    expect('localPrivacyFooter' in COPY.zh).toBe(false);
    expect('localPrivacyFooter' in COPY.en).toBe(false);

    const popupApp = fs.readFileSync(path.join(ROOT_DIR, 'entrypoints', 'popup', 'App.tsx'), 'utf8');
    const popupCss = fs.readFileSync(path.join(ROOT_DIR, 'entrypoints', 'popup', 'popup.css'), 'utf8');

    expect(popupApp).not.toContain('tp-live-dot');
    expect(popupApp).not.toContain('tp-ins-hint');
    expect(popupApp).not.toContain('tp-footer');
    expect(popupApp).toContain('tp-ins-chevron');
    expect(popupCss).not.toContain('.tp-live-dot');
    expect(popupCss).not.toContain('.tp-ins-hint');
    expect(popupCss).not.toContain('.tp-footer');
  });
});
