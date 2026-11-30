import type { BridgeEvent, DeckSettings, WindowMode } from '../types';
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

  async getSettings(): Promise<DeckSettings | null> {
    return this.getKv<DeckSettings>('settings');
  }

  async saveSettings(settings: DeckSettings): Promise<void> {
    await this.setKv<DeckSettings>('settings', settings);
  }
}
