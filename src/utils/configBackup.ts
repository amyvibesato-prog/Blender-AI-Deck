import type { Locale } from '../i18n/types';
import type {
  BridgeSettings,
  CheckpointStrategy,
  ContextScopeConfig,
  DeckMacro,
  ExportedDeckConfig,
  MacroCategory,
} from '../types';
import { DEFAULT_CONTEXT_SCOPE_CONFIG } from './sceneDigest';

export const DEFAULT_BRIDGE_SETTINGS: BridgeSettings = {
  wsUrl: 'ws://127.0.0.1:8765',
  timeoutMs: 8000,
  autoReconnect: true,
  autoCheckpointBeforeAi: true,
  checkpointStrategy: 'blender_undo_ram',
  maxAutoCheckpoints: 12,
  protectManualCheckpoints: true,
};

const VALID_STRATEGIES = new Set<CheckpointStrategy>([
  'blender_undo_ram',
  'collection_blend',
  'full_blend',
]);

const VALID_SCOPE_MODES = new Set(['all', 'collections', 'selected']);

const VALID_MACRO_CATEGORIES = new Set<MacroCategory>([
  'lighting',
  'geometry',
  'scene',
  'render',
  'custom',
]);

export function buildExportedConfigPayload(
  bridgeSettings: BridgeSettings,
  contextScope: ContextScopeConfig,
  customMacros: DeckMacro[]
): ExportedDeckConfig {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    bridgeSettings: { ...bridgeSettings },
    contextScope: {
      ...contextScope,
      enabledCollectionIds: [...contextScope.enabledCollectionIds],
      excludedObjectIds: [...contextScope.excludedObjectIds],
    },
    customMacros: customMacros.map((m) => ({ ...m, isBuiltIn: false })),
  };
}

export function triggerConfigJsonDownload(payload: ExportedDeckConfig): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `blender-ai-deck-config-${dateStamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

export type ParseConfigResult =
  | { ok: true; config: ExportedDeckConfig }
  | { ok: false; error: string };

export function parseAndValidateConfigJson(
  rawText: string,
  locale: Locale = 'uk'
): ParseConfigResult {
  const isEn = locale === 'en';
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: isEn
        ? 'File is not valid JSON. Check the syntax and try again.'
        : 'Файл не є коректним JSON. Перевірте синтаксис і спробуйте ще раз.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      error: isEn
        ? 'Invalid config structure (expected a JSON object).'
        : 'Некоректна структура конфігурації (очікується JSON-обʼєкт).',
    };
  }

  const root = parsed as Record<string, unknown>;
  const rawBridge = root.bridgeSettings as Record<string, unknown> | undefined;
  const rawScope = root.contextScope as Record<string, unknown> | undefined;
  const rawMacros = root.customMacros;

  if (!rawBridge || typeof rawBridge !== 'object') {
    return {
      ok: false,
      error: isEn
        ? 'Missing bridgeSettings section in the file.'
        : 'У файлі відсутня секція bridgeSettings.',
    };
  }

  if (!rawScope || typeof rawScope !== 'object') {
    return {
      ok: false,
      error: isEn
        ? 'Missing contextScope section in the file.'
        : 'У файлі відсутня секція contextScope.',
    };
  }

  if (!Array.isArray(rawMacros)) {
    return {
      ok: false,
      error: isEn
        ? 'customMacros section must be an array.'
        : 'Секція customMacros має бути масивом.',
    };
  }

  const wsUrl =
    typeof rawBridge.wsUrl === 'string' && rawBridge.wsUrl.trim().length > 0
      ? rawBridge.wsUrl.trim()
      : DEFAULT_BRIDGE_SETTINGS.wsUrl;

  if (!wsUrl.startsWith('ws://') && !wsUrl.startsWith('wss://')) {
    return {
      ok: false,
      error: isEn
        ? 'bridgeSettings.wsUrl must start with ws:// or wss://.'
        : 'Поле bridgeSettings.wsUrl має починатися з ws:// або wss://.',
    };
  }

  const timeoutMs =
    typeof rawBridge.timeoutMs === 'number' &&
    rawBridge.timeoutMs >= 1000 &&
    rawBridge.timeoutMs <= 60000
      ? Math.round(rawBridge.timeoutMs)
      : DEFAULT_BRIDGE_SETTINGS.timeoutMs;

  const strategy =
    typeof rawBridge.checkpointStrategy === 'string' &&
    VALID_STRATEGIES.has(rawBridge.checkpointStrategy as CheckpointStrategy)
      ? (rawBridge.checkpointStrategy as CheckpointStrategy)
      : DEFAULT_BRIDGE_SETTINGS.checkpointStrategy;

  const maxAutoCheckpoints =
    typeof rawBridge.maxAutoCheckpoints === 'number' &&
    rawBridge.maxAutoCheckpoints >= 1 &&
    rawBridge.maxAutoCheckpoints <= 100
      ? Math.round(rawBridge.maxAutoCheckpoints)
      : DEFAULT_BRIDGE_SETTINGS.maxAutoCheckpoints;

  const validatedBridge: BridgeSettings = {
    wsUrl,
    timeoutMs,
    autoReconnect:
      typeof rawBridge.autoReconnect === 'boolean'
        ? rawBridge.autoReconnect
        : DEFAULT_BRIDGE_SETTINGS.autoReconnect,
    autoCheckpointBeforeAi:
      typeof rawBridge.autoCheckpointBeforeAi === 'boolean'
        ? rawBridge.autoCheckpointBeforeAi
        : DEFAULT_BRIDGE_SETTINGS.autoCheckpointBeforeAi,
    checkpointStrategy: strategy,
    maxAutoCheckpoints,
    protectManualCheckpoints:
      typeof rawBridge.protectManualCheckpoints === 'boolean'
        ? rawBridge.protectManualCheckpoints
        : DEFAULT_BRIDGE_SETTINGS.protectManualCheckpoints,
  };

  const scopeMode =
    typeof rawScope.mode === 'string' && VALID_SCOPE_MODES.has(rawScope.mode)
      ? (rawScope.mode as ContextScopeConfig['mode'])
      : DEFAULT_CONTEXT_SCOPE_CONFIG.mode;

  const validatedScope: ContextScopeConfig = {
    mode: scopeMode,
    enabledCollectionIds: Array.isArray(rawScope.enabledCollectionIds)
      ? rawScope.enabledCollectionIds.filter((v): v is string => typeof v === 'string')
      : [...DEFAULT_CONTEXT_SCOPE_CONFIG.enabledCollectionIds],
    excludedObjectIds: Array.isArray(rawScope.excludedObjectIds)
      ? rawScope.excludedObjectIds.filter((v): v is string => typeof v === 'string')
      : [],
    includeMaterials:
      typeof rawScope.includeMaterials === 'boolean'
        ? rawScope.includeMaterials
        : DEFAULT_CONTEXT_SCOPE_CONFIG.includeMaterials,
    includeDimensions:
      typeof rawScope.includeDimensions === 'boolean'
        ? rawScope.includeDimensions
        : DEFAULT_CONTEXT_SCOPE_CONFIG.includeDimensions,
    includeRotation:
      typeof rawScope.includeRotation === 'boolean'
        ? rawScope.includeRotation
        : DEFAULT_CONTEXT_SCOPE_CONFIG.includeRotation,
  };

  const validatedMacros: DeckMacro[] = [];
  for (let i = 0; i < rawMacros.length; i += 1) {
    const item = rawMacros[i];
    if (!item || typeof item !== 'object') {
      return {
        ok: false,
        error: isEn
          ? `Invalid item in customMacros[${i}].`
          : `Некоректний елемент у customMacros[${i}].`,
      };
    }
    const m = item as Record<string, unknown>;
    if (
      typeof m.name !== 'string' ||
      !m.name.trim() ||
      typeof m.code !== 'string' ||
      !m.code.trim()
    ) {
      return {
        ok: false,
        error: isEn
          ? `Macro #${i + 1} must contain non-empty name and code fields.`
          : `Макрос #${i + 1} має містити непорожні поля name та code.`,
      };
    }

    const cat =
      typeof m.category === 'string' &&
      VALID_MACRO_CATEGORIES.has(m.category as MacroCategory)
        ? (m.category as MacroCategory)
        : 'custom';

    validatedMacros.push({
      id:
        typeof m.id === 'string' && m.id.trim()
          ? m.id.trim()
          : `macro_imp_${Date.now()}_${i}`,
      name: m.name.trim(),
      description:
        typeof m.description === 'string' && m.description.trim()
          ? m.description.trim()
          : isEn
            ? 'Imported custom macro.'
            : 'Імпортований користувацький макрос.',
      category: cat,
      code: m.code,
      isBuiltIn: false,
      estimatedSavedTokens:
        typeof m.estimatedSavedTokens === 'number' &&
        Number.isFinite(m.estimatedSavedTokens)
          ? Math.max(0, Math.min(5000, Math.round(m.estimatedSavedTokens)))
          : 120,
    });
  }

  return {
    ok: true,
    config: {
      version: 1,
      exportedAt:
        typeof root.exportedAt === 'string'
          ? root.exportedAt
          : new Date().toISOString(),
      bridgeSettings: validatedBridge,
      contextScope: validatedScope,
      customMacros: validatedMacros,
    },
  };
}
