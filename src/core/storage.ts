import type { ProofRecord, UserPreferences } from './types';

export const HISTORY_STORAGE_KEY = 'typeproof:history';
export const PREFS_STORAGE_KEY = 'typeproof:prefs';
export const MAX_HISTORY_RECORDS = 20;

export const DEFAULT_PREFERENCES: UserPreferences = {
  lang: null,
  style: 'receipt',
  ecgTheme: 'dark',
};

function getLocalStorage() {
  if (typeof browser !== 'undefined' && browser.storage && browser.storage.local) {
    return browser.storage.local;
  }
  return null;
}

let historyWriteQueue: Promise<unknown> = Promise.resolve();

function enqueueHistoryWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = historyWriteQueue.then(task, task);
  historyWriteQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function loadHistory(): Promise<ProofRecord[]> {
  const area = getLocalStorage();
  if (!area) return [];
  const data = await area.get(HISTORY_STORAGE_KEY);
  const list = data[HISTORY_STORAGE_KEY];
  return Array.isArray(list) ? (list as ProofRecord[]) : [];
}

export function saveArchivedRecord(record: ProofRecord): Promise<ProofRecord[]> {
  return enqueueHistoryWrite(async () => {
    const area = getLocalStorage();
    const current = await loadHistory();
    const deduped = current.filter((item) => item.id !== record.id);
    const next = [record, ...deduped].slice(0, MAX_HISTORY_RECORDS);
    if (area) {
      await area.set({ [HISTORY_STORAGE_KEY]: next });
    }
    return next;
  });
}

export function deleteHistoryRecord(id: string): Promise<ProofRecord[]> {
  return enqueueHistoryWrite(async () => {
    const area = getLocalStorage();
    const current = await loadHistory();
    const next = current.filter((item) => item.id !== id);
    if (area) {
      await area.set({ [HISTORY_STORAGE_KEY]: next });
    }
    return next;
  });
}

export function clearHistory(): Promise<void> {
  return enqueueHistoryWrite(async () => {
    const area = getLocalStorage();
    if (area) {
      await area.set({ [HISTORY_STORAGE_KEY]: [] });
    }
  });
}

export async function loadPreferences(): Promise<UserPreferences> {
  const area = getLocalStorage();
  if (!area) return { ...DEFAULT_PREFERENCES };
  const data = await area.get(PREFS_STORAGE_KEY);
  const raw = data[PREFS_STORAGE_KEY] as Partial<UserPreferences> | undefined;
  return {
    lang: raw?.lang === 'zh' || raw?.lang === 'en' ? raw.lang : null,
    style: raw?.style === 'ecg' ? 'ecg' : 'receipt',
    ecgTheme: raw?.ecgTheme === 'light' ? 'light' : 'dark',
  };
}

export async function savePreferences(partial: Partial<UserPreferences>): Promise<UserPreferences> {
  const current = await loadPreferences();
  const next: UserPreferences = {
    ...current,
    ...partial,
  };
  const area = getLocalStorage();
  if (area) {
    await area.set({ [PREFS_STORAGE_KEY]: next });
  }
  return next;
}
