import type { SavedAccountEntry } from '../shared/auth';

const STORAGE_KEY = 'ot_saved_accounts_v1';

export function loadSavedAccounts(): SavedAccountEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const cleaned: SavedAccountEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const candidate = item as Partial<SavedAccountEntry>;
      if (
        typeof candidate.userId === 'string' &&
        typeof candidate.email === 'string' &&
        typeof candidate.fullName === 'string'
      ) {
        cleaned.push({
          userId: candidate.userId,
          fullName: candidate.fullName,
          email: candidate.email,
          savedAt: typeof candidate.savedAt === 'number' ? candidate.savedAt : Date.now(),
        });
      }
    }
    return cleaned;
  } catch {
    return [];
  }
}

function writeSavedAccounts(entries: SavedAccountEntry[]): SavedAccountEntry[] {
  const sanitized = entries.map((e) => ({
    userId: e.userId,
    fullName: e.fullName,
    email: e.email,
    savedAt: e.savedAt,
  }));
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // ignore storage quota errors
    }
  }
  return sanitized;
}

export function upsertSavedAccount(entry: SavedAccountEntry): SavedAccountEntry[] {
  const existing = loadSavedAccounts().filter((item) => item.userId !== entry.userId);
  const next = [
    {
      userId: entry.userId,
      fullName: entry.fullName,
      email: entry.email,
      savedAt: entry.savedAt,
    },
    ...existing,
  ].slice(0, 5);
  return writeSavedAccounts(next);
}

export function removeSavedAccount(userId: string): SavedAccountEntry[] {
  const next = loadSavedAccounts().filter((item) => item.userId !== userId);
  return writeSavedAccounts(next);
}
