import type { BridgeEvent, DeckSettings, WindowMode } from '../types';

export interface StorageAdapter {
  getEvents(): Promise<BridgeEvent[]>;
  saveEvent(event: BridgeEvent): Promise<void>;
  saveEvents(events: BridgeEvent[]): Promise<void>;
  clearEvents(): Promise<void>;
  getUiMode(): Promise<WindowMode | null>;
  saveUiMode(mode: WindowMode): Promise<void>;
  getSettings(): Promise<DeckSettings | null>;
  saveSettings(settings: DeckSettings): Promise<void>;
}
