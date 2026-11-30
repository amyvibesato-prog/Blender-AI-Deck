import type { Locale } from '../i18n/types';
import type {
  BridgeEvent,
  BridgeSettings,
  CheckpointHistoryState,
  ContextScopeConfig,
  DeckMacro,
  DeckSettings,
  WindowMode,
} from '../types';
import type { StorageAdapter } from './StorageAdapter';

const DB_NAME = 'blender_ai_deck_v1';
const DB_VERSION = 1;
const STORE_EVENTS = 'events';
const STORE_KV = 'kv';

interface KvRecord<T> {
  key: string;
  value: T;
}

export class IndexedDBAdapter implements StorageAdapter {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private memoryEvents: BridgeEvent[] = [];
  private memoryKv = new Map<string, unknown>();

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) {
      return this.dbPromise;
    }

    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      return Promise.reject(new Error('IndexedDB недоступна у поточному середовищі'));
    }

    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_EVENTS)) {
          const eventStore = db.createObjectStore(STORE_EVENTS, { keyPath: 'id' });
          eventStore.createIndex('createdAt', 'createdAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV, { keyPath: 'key' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Не вдалося відкрити IndexedDB'));
    });

    return this.dbPromise;
  }

  private async runTransaction<T>(
    storeName: string,
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore) => IDBRequest<T>
  ): Promise<T> {
    const db = await this.openDb();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const request = operation(store);

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Помилка транзакції IndexedDB'));
    });
  }

  async getEvents(): Promise<BridgeEvent[]> {
    try {
      const events = await this.runTransaction<BridgeEvent[]>(STORE_EVENTS, 'readonly', (store) =>
        store.getAll()
      );
      return events.sort((a, b) => b.createdAt - a.createdAt);
    } catch {
      return [...this.memoryEvents].sort((a, b) => b.createdAt - a.createdAt);
    }
  }

  async saveEvent(event: BridgeEvent): Promise<void> {
    this.memoryEvents = [event, ...this.memoryEvents.filter((item) => item.id !== event.id)];
    try {
      await this.runTransaction(STORE_EVENTS, 'readwrite', (store) => store.put(event));
    } catch {
      // Fallback kept in memoryEvents
    }
  }

  async saveEvents(events: BridgeEvent[]): Promise<void> {
    this.memoryEvents = [...events];
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_EVENTS, 'readwrite');
        const store = tx.objectStore(STORE_EVENTS);
        for (const event of events) {
          store.put(event);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Помилка пакетного запису в IndexedDB'));
      });
    } catch {
      // Fallback kept in memoryEvents
    }
  }

  async clearEvents(): Promise<void> {
    this.memoryEvents = [];
    try {
      await this.runTransaction(STORE_EVENTS, 'readwrite', (store) => store.clear());
    } catch {
      // Fallback cleared
    }
  }

  private async getKv<T>(key: string): Promise<T | null> {
    try {
      const record = await this.runTransaction<KvRecord<T> | undefined>(
        STORE_KV,
        'readonly',
        (store) => store.get(key)
      );
      return record ? record.value : null;
    } catch {
      return (this.memoryKv.get(key) as T | undefined) ?? null;
    }
  }

  private async setKv<T>(key: string, value: T): Promise<void> {
    this.memoryKv.set(key, value);
    try {
      await this.runTransaction(STORE_KV, 'readwrite', (store) => store.put({ key, value }));
    } catch {
      // Fallback kept in memoryKv
    }
  }

  async getUiMode(): Promise<WindowMode | null> {
    return this.getKv<WindowMode>('uiMode');
  }

  async saveUiMode(mode: WindowMode): Promise<void> {
    await this.setKv<WindowMode>('uiMode', mode);
  }

  async getLocale(): Promise<Locale | null> {
    const saved = await this.getKv<Locale>('locale');
    return saved === 'uk' || saved === 'en' ? saved : null;
  }

  async saveLocale(locale: Locale): Promise<void> {
    await this.setKv<Locale>('locale', locale);
  }

  async getSettings(): Promise<DeckSettings | null> {
    return this.getKv<DeckSettings>('settings');
  }

  async saveSettings(settings: DeckSettings): Promise<void> {
    await this.setKv<DeckSettings>('settings', settings);
  }

  async getContextScopeConfig(): Promise<ContextScopeConfig | null> {
    return this.getKv<ContextScopeConfig>('contextScopeConfig');
  }

  async saveContextScopeConfig(config: ContextScopeConfig): Promise<void> {
    await this.setKv<ContextScopeConfig>('contextScopeConfig', config);
  }

  async getCheckpointHistory(): Promise<CheckpointHistoryState | null> {
    return this.getKv<CheckpointHistoryState>('checkpointHistory');
  }

  async saveCheckpointHistory(state: CheckpointHistoryState): Promise<void> {
    await this.setKv<CheckpointHistoryState>('checkpointHistory', state);
  }

  async getCustomMacros(): Promise<DeckMacro[]> {
    const saved = await this.getKv<DeckMacro[]>('customMacros');
    return Array.isArray(saved) ? saved : [];
  }

  async saveCustomMacros(macros: DeckMacro[]): Promise<void> {
    await this.setKv<DeckMacro[]>('customMacros', macros);
  }

  async getMacroSavings(): Promise<number> {
    const saved = await this.getKv<number>('macroSavingsTokens');
    return typeof saved === 'number' && Number.isFinite(saved) ? saved : 0;
  }

  async saveMacroSavings(totalSavedTokens: number): Promise<void> {
    await this.setKv<number>('macroSavingsTokens', totalSavedTokens);
  }

  async getBridgeSettings(): Promise<BridgeSettings | null> {
    return this.getKv<BridgeSettings>('bridgeSettings');
  }

  async saveBridgeSettings(settings: BridgeSettings): Promise<void> {
    await this.setKv<BridgeSettings>('bridgeSettings', settings);
  }

  async clearAllData(): Promise<void> {
    this.memoryEvents = [];
    this.memoryKv.clear();
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_EVENTS, STORE_KV], 'readwrite');
        tx.objectStore(STORE_EVENTS).clear();
        tx.objectStore(STORE_KV).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Помилка очищення IndexedDB'));
      });
    } catch {
      // Fallback already cleared in memory
    }
  }
}
