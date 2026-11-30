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

const MAX_EVENTS = 100;

const FILES = {
  events: 'events.json',
  uiMode: 'ui-mode.json',
  locale: 'locale.json',
  settings: 'settings.json',
  contextScope: 'context-scope.json',
  checkpoints: 'checkpoints.json',
  customMacros: 'custom-macros.json',
  macroSavings: 'macro-savings.json',
  bridgeSettings: 'bridge-settings.json',
} as const;

export class NativeFsAdapter implements StorageAdapter {
  private get api() {
    const bridge = window.blenderDeckDesktop;
    if (!bridge?.fs) {
      throw new Error('blenderDeckDesktop.fs bridge is unavailable');
    }
    return bridge.fs;
  }

  async getEvents(): Promise<BridgeEvent[]> {
    const items = await this.api.readJson<BridgeEvent[]>(FILES.events);
    if (!Array.isArray(items)) return [];
    return items.sort((a, b) => b.createdAt - a.createdAt);
  }

  async saveEvent(event: BridgeEvent): Promise<void> {
    const current = await this.getEvents();
    const filtered = current.filter((item) => item.id !== event.id);
    const next = [event, ...filtered]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, MAX_EVENTS);
    await this.api.writeJson(FILES.events, next);
  }

  async saveEvents(events: BridgeEvent[]): Promise<void> {
    const next = [...events]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, MAX_EVENTS);
    await this.api.writeJson(FILES.events, next);
  }

  async clearEvents(): Promise<void> {
    await this.api.writeJson(FILES.events, []);
  }

  async getUiMode(): Promise<WindowMode | null> {
    const mode = await this.api.readJson<WindowMode>(FILES.uiMode);
    return mode === 'hud' || mode === 'deck' ? mode : null;
  }

  async saveUiMode(mode: WindowMode): Promise<void> {
    await this.api.writeJson(FILES.uiMode, mode);
  }

  async getLocale(): Promise<Locale | null> {
    const loc = await this.api.readJson<Locale>(FILES.locale);
    return loc === 'uk' || loc === 'en' ? loc : null;
  }

  async saveLocale(locale: Locale): Promise<void> {
    await this.api.writeJson(FILES.locale, locale);
  }

  async getSettings(): Promise<DeckSettings | null> {
    return this.api.readJson<DeckSettings>(FILES.settings);
  }

  async saveSettings(settings: DeckSettings): Promise<void> {
    await this.api.writeJson(FILES.settings, settings);
  }

  async getContextScopeConfig(): Promise<ContextScopeConfig | null> {
    return this.api.readJson<ContextScopeConfig>(FILES.contextScope);
  }

  async saveContextScopeConfig(config: ContextScopeConfig): Promise<void> {
    await this.api.writeJson(FILES.contextScope, config);
  }

  async getCheckpointHistory(): Promise<CheckpointHistoryState | null> {
    return this.api.readJson<CheckpointHistoryState>(FILES.checkpoints);
  }

  async saveCheckpointHistory(state: CheckpointHistoryState): Promise<void> {
    await this.api.writeJson(FILES.checkpoints, state);
  }

  async getCustomMacros(): Promise<DeckMacro[]> {
    const macros = await this.api.readJson<DeckMacro[]>(FILES.customMacros);
    return Array.isArray(macros) ? macros : [];
  }

  async saveCustomMacros(macros: DeckMacro[]): Promise<void> {
    await this.api.writeJson(FILES.customMacros, macros);
  }

  async getMacroSavings(): Promise<number> {
    const val = await this.api.readJson<number>(FILES.macroSavings);
    return typeof val === 'number' && Number.isFinite(val) ? val : 0;
  }

  async saveMacroSavings(totalSavedTokens: number): Promise<void> {
    await this.api.writeJson(FILES.macroSavings, totalSavedTokens);
  }

  async getBridgeSettings(): Promise<BridgeSettings | null> {
    return this.api.readJson<BridgeSettings>(FILES.bridgeSettings);
  }

  async saveBridgeSettings(settings: BridgeSettings): Promise<void> {
    await this.api.writeJson(FILES.bridgeSettings, settings);
  }

  async clearAllData(): Promise<void> {
    await this.api.clearAll();
  }
}
