import type {
  GitHubConfig,
  QueuedUploadItem,
  ThemeMode,
  UploadHistoryItem,
  UploadPreferences,
} from '../types';

const CONFIG_KEY = 'gitdrop_config_v1';
const HISTORY_KEY = 'gitdrop_history_v1';
const THEME_KEY = 'gitdrop_theme_v1';
const PREFS_KEY = 'gitdrop_prefs_v1';
const OFFLINE_SIM_KEY = 'gitdrop_offline_sim_v1';

const DB_NAME = 'gitdrop_idb';
const DB_VERSION = 1;
const QUEUE_STORE = 'offline_queue';
const CACHE_STORE = 'file_cache';

export const DEFAULT_CONFIG: GitHubConfig = {
  token: '',
  owner: '',
  repo: '',
  branch: 'main',
  basePath: 'uploads',
  commitTemplate: 'chore: upload {filename} via GitDrop',
  overwriteExisting: false,
};

export const DEFAULT_PREFS: UploadPreferences = {
  compressionEnabled: true,
  compressionFormat: 'gzip',
  skipIfLarger: true,
  encryptionEnabled: false,
  imageOptimizeEnabled: false,
  imageMaxDimension: 1920,
  imageQuality: 0.85,
  imageConvertWebp: true,
};

const SESSION_TOKEN_KEY = 'gitdrop_session_token_v1';

export function loadConfig(sessionOnlyToken = false): GitHubConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    const base = raw ? { ...DEFAULT_CONFIG, ...JSON.parse(raw) } : { ...DEFAULT_CONFIG };
    if (sessionOnlyToken) {
      const sessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY) || '';
      return { ...base, token: sessionToken || base.token };
    }
    return base;
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function saveConfig(config: GitHubConfig, sessionOnlyToken = false): void {
  if (sessionOnlyToken) {
    sessionStorage.setItem(SESSION_TOKEN_KEY, config.token);
    localStorage.setItem(CONFIG_KEY, JSON.stringify({ ...config, token: '' }));
  } else {
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  }
}

export function clearStoredToken(): void {
  try {
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GitHubConfig>;
      localStorage.setItem(CONFIG_KEY, JSON.stringify({ ...DEFAULT_CONFIG, ...parsed, token: '' }));
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadHistory(): UploadHistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(items: UploadHistoryItem[]): void {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
}

export function loadTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: ThemeMode): void {
  localStorage.setItem(THEME_KEY, theme);
}

export function loadUploadPrefs(): UploadPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveUploadPrefs(prefs: UploadPreferences): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

export function loadManualOffline(): boolean {
  try {
    return localStorage.getItem(OFFLINE_SIM_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveManualOffline(value: boolean): void {
  localStorage.setItem(OFFLINE_SIM_KEY, value ? 'true' : 'false');
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        db.createObjectStore(QUEUE_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(CACHE_STORE)) {
        db.createObjectStore(CACHE_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllQueuedUploads(): Promise<QueuedUploadItem[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readonly');
    const store = tx.objectStore(QUEUE_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as QueuedUploadItem[]) || [];
      items.sort((a, b) => a.createdAt - b.createdAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function putQueuedUpload(item: QueuedUploadItem): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    tx.objectStore(QUEUE_STORE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteQueuedUpload(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    tx.objectStore(QUEUE_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function cacheFilePayload(id: string, payload: ArrayBuffer): Promise<void> {
  try {
    // Skip caching very large files (>25MB) to keep IndexedDB nimble
    if (payload.byteLength > 25 * 1024 * 1024) return;
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).put({ id, payload, cachedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-critical cache failure
  }
}

export async function getCachedFilePayload(id: string): Promise<ArrayBuffer | null> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readonly');
      const req = tx.objectStore(CACHE_STORE).get(id);
      req.onsuccess = () => {
        const result = req.result as { id: string; payload: ArrayBuffer } | undefined;
        resolve(result ? result.payload : null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function removeCachedFilePayload(id: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export async function clearAllCachedPayloads(): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(CACHE_STORE, 'readwrite');
    tx.objectStore(CACHE_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCachedPayloadCount(): Promise<number> {
  try {
    const db = await openDB();
    return await new Promise<number>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readonly');
      const req = tx.objectStore(CACHE_STORE).count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return 0;
  }
}
