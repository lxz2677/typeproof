import type { SiteAdapter } from './types';
import { XAdapter } from './x';

const adapters: SiteAdapter[] = [];

export function registerSiteAdapter(adapter: SiteAdapter): void {
  if (adapters.some((existing) => existing.id === adapter.id)) return;
  adapters.push(adapter);
}

export function getSiteAdapters(): readonly SiteAdapter[] {
  return adapters;
}

export function matchSiteAdapter(url: string): SiteAdapter | null {
  return adapters.find((adapter) => adapter.matchesUrl(url)) ?? null;
}

// V1 registers XAdapter only; future platforms (Threads, Xiaohongshu, Jike...)
// plug in here via registerSiteAdapter(...).
registerSiteAdapter(XAdapter);
