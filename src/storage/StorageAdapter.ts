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

export interface StorageAdapter {
  getEvents(): Promise<BridgeEvent[]>;
  saveEvent(event: BridgeEvent): Promise<void>;
  saveEvents(events: BridgeEvent[]): Promise<void>;
  clearEvents(): Promise<void>;
  getUiMode(): Promise<WindowMode | null>;
  saveUiMode(mode: WindowMode): Promise<void>;
  getLocale(): Promise<Locale | null>;
  saveLocale(locale: Locale): Promise<void>;
  getSettings(): Promise<DeckSettings | null>;
  saveSettings(settings: DeckSettings): Promise<void>;
  getContextScopeConfig(): Promise<ContextScopeConfig | null>;
  saveContextScopeConfig(config: ContextScopeConfig): Promise<void>;
  getCheckpointHistory(): Promise<CheckpointHistoryState | null>;
  saveCheckpointHistory(state: CheckpointHistoryState): Promise<void>;
  getCustomMacros(): Promise<DeckMacro[]>;
  saveCustomMacros(macros: DeckMacro[]): Promise<void>;
  getMacroSavings(): Promise<number>;
  saveMacroSavings(totalSavedTokens: number): Promise<void>;
  getBridgeSettings(): Promise<BridgeSettings | null>;
  saveBridgeSettings(settings: BridgeSettings): Promise<void>;
  clearAllData(): Promise<void>;
}
