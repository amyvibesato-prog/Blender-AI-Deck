import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BridgeView } from './components/deck/BridgeView';
import { ContextView } from './components/deck/ContextView';
import { DeckHeader } from './components/deck/DeckHeader';
import { HistoryView } from './components/deck/HistoryView';
import {
  DEFAULT_FEED_LEFT_WIDTH,
  DEFAULT_FEED_PREVIEW_HEIGHT,
  LiveFeedView,
} from './components/deck/LiveFeedView';
import {
  MacroEditorModal,
  type MacroFormPayload,
} from './components/deck/MacroEditorModal';
import { MacrosView } from './components/deck/MacrosView';
import { TokenAnalyticsView } from './components/deck/TokenAnalyticsView';
import { CompactHud } from './components/hud/CompactHud';
import { ConfirmModal } from './components/ui/ConfirmModal';
import { FloatingWindow } from './components/ui/FloatingWindow';
import { ToastContainer } from './components/ui/ToastContainer';
import type { BridgeAdapter } from './bridge/BridgeAdapter';
import {
  createInitialSeedEvents,
  HistoryStartError,
  MockBridgeAdapter,
} from './bridge/MockBridgeAdapter';
import {
  DEFAULT_WS_BRIDGE_URL,
  WebSocketBridgeAdapter,
} from './bridge/WebSocketBridgeAdapter';
import { BUILT_IN_MACROS } from './data/blKitCatalog';
import { I18nProvider, translate } from './i18n/I18nContext';
import type { Locale, TranslationKey } from './i18n/types';
import { IndexedDBAdapter } from './storage/IndexedDBAdapter';
import { NativeFsAdapter } from './storage/NativeFsAdapter';
import type { StorageAdapter } from './storage/StorageAdapter';
import './types/desktopBridge';
import type {
  ActiveExecution,
  BridgeConnectionStatus,
  BridgeEvent,
  BridgeMode,
  BridgeSettings,
  ContextScopeConfig,
  DeckMacro,
  DeckSettings,
  DeckTab,
  EventFilterType,
  ExportedDeckConfig,
  SceneCheckpoint,
  SceneDigestSummary,
  SceneSnapshot,
  ToastItem,
  ToastVariant,
  TokenEstimateStats,
  WindowMode,
  WsConnectionState,
} from './types';
import {
  buildExportedConfigPayload,
  DEFAULT_BRIDGE_SETTINGS,
  triggerConfigJsonDownload,
} from './utils/configBackup';
import {
  buildSceneDigest,
  DEFAULT_CONTEXT_SCOPE_CONFIG,
  estimateTokenStats,
  filterSceneObjects,
} from './utils/sceneDigest';

const DEFAULT_SETTINGS: DeckSettings = {
  bridgeMode: 'mock',
  wsUrl: DEFAULT_WS_BRIDGE_URL,
  dryRun: false,
  alwaysOnTop: true,
  activeTab: 'feed',
  previewExpanded: true,
  initialized: true,
  feedLeftWidth: DEFAULT_FEED_LEFT_WIDTH,
  feedPreviewHeight: DEFAULT_FEED_PREVIEW_HEIGHT,
};

const BUILT_IN_MACRO_KEYS: Record<
  string,
  { name: TranslationKey; description: TranslationKey }
> = {
  macro_three_point: {
    name: 'builtInMacros.macro_three_point.name',
    description: 'builtInMacros.macro_three_point.description',
  },
  macro_drop_z0: {
    name: 'builtInMacros.macro_drop_z0.name',
    description: 'builtInMacros.macro_drop_z0.description',
  },
  macro_bevel_smooth: {
    name: 'builtInMacros.macro_bevel_smooth.name',
    description: 'builtInMacros.macro_bevel_smooth.description',
  },
  macro_clear_col: {
    name: 'builtInMacros.macro_clear_col.name',
    description: 'builtInMacros.macro_clear_col.description',
  },
  macro_toggle_render: {
    name: 'builtInMacros.macro_toggle_render.name',
    description: 'builtInMacros.macro_toggle_render.description',
  },
  macro_preview_2x2: {
    name: 'builtInMacros.macro_preview_2x2.name',
    description: 'builtInMacros.macro_preview_2x2.description',
  },
  macro_apply_scale: {
    name: 'builtInMacros.macro_apply_scale.name',
    description: 'builtInMacros.macro_apply_scale.description',
  },
  macro_origin_bottom: {
    name: 'builtInMacros.macro_origin_bottom.name',
    description: 'builtInMacros.macro_origin_bottom.description',
  },
  macro_fix_mesh: {
    name: 'builtInMacros.macro_fix_mesh.name',
    description: 'builtInMacros.macro_fix_mesh.description',
  },
  macro_mirror_x: {
    name: 'builtInMacros.macro_mirror_x.name',
    description: 'builtInMacros.macro_mirror_x.description',
  },
  macro_purge_orphans: {
    name: 'builtInMacros.macro_purge_orphans.name',
    description: 'builtInMacros.macro_purge_orphans.description',
  },
  macro_wireframe_overlay: {
    name: 'builtInMacros.macro_wireframe_overlay.name',
    description: 'builtInMacros.macro_wireframe_overlay.description',
  },
  macro_auto_rename: {
    name: 'builtInMacros.macro_auto_rename.name',
    description: 'builtInMacros.macro_auto_rename.description',
  },
  macro_frame_camera: {
    name: 'builtInMacros.macro_frame_camera.name',
    description: 'builtInMacros.macro_frame_camera.description',
  },
  macro_studio_backdrop: {
    name: 'builtInMacros.macro_studio_backdrop.name',
    description: 'builtInMacros.macro_studio_backdrop.description',
  },
  macro_cycles_optix: {
    name: 'builtInMacros.macro_cycles_optix.name',
    description: 'builtInMacros.macro_cycles_optix.description',
  },
};

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export default function App() {
  const storageRef = useRef<StorageAdapter | null>(null);
  if (!storageRef.current) {
    storageRef.current =
      typeof window !== 'undefined' && window.blenderDeckDesktop?.isDesktopApp
        ? new NativeFsAdapter()
        : new IndexedDBAdapter();
  }

  const mockBridgeRef = useRef<MockBridgeAdapter | null>(null);
  if (!mockBridgeRef.current) {
    mockBridgeRef.current = new MockBridgeAdapter();
  }

  const wsBridgeRef = useRef<WebSocketBridgeAdapter | null>(null);
  if (!wsBridgeRef.current) {
    wsBridgeRef.current = new WebSocketBridgeAdapter(DEFAULT_WS_BRIDGE_URL);
  }

  const [hydrated, setHydrated] = useState(false);
  const [locale, setLocale] = useState<Locale>('uk');
  const [windowMode, setWindowMode] = useState<WindowMode>('deck');
  const [settings, setSettings] = useState<DeckSettings>(DEFAULT_SETTINGS);
  const [bridgeSettings, setBridgeSettings] = useState<BridgeSettings>(
    DEFAULT_BRIDGE_SETTINGS
  );
  const [contextScope, setContextScope] = useState<ContextScopeConfig>(
    DEFAULT_CONTEXT_SCOPE_CONFIG
  );
  const [events, setEvents] = useState<BridgeEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [filter, setFilter] = useState<EventFilterType>('all');
  const [bridgeStatus, setBridgeStatus] = useState<BridgeConnectionStatus>('idle');
  const [wsState, setWsState] = useState<WsConnectionState>('disconnected');
  const [bridgeLastError, setBridgeLastError] = useState<string | null>(null);
  const [lastPingMs, setLastPingMs] = useState<number | null>(null);
  const [isPinging, setIsPinging] = useState(false);
  const [isConnectingWs, setIsConnectingWs] = useState(false);
  const [activeExecution, setActiveExecution] = useState<ActiveExecution | null>(null);
  const [sceneDigest, setSceneDigest] = useState<SceneDigestSummary>(() =>
    mockBridgeRef.current!.getSceneDigest()
  );
  const [sceneSnapshot, setSceneSnapshot] = useState<SceneSnapshot>(() =>
    mockBridgeRef.current!.getSceneSnapshot()
  );
  const [checkpoints, setCheckpoints] = useState<SceneCheckpoint[]>(() =>
    mockBridgeRef.current!.getCheckpoints()
  );
  const [activeCheckpointId, setActiveCheckpointId] = useState<string | null>(() =>
    mockBridgeRef.current!.getActiveCheckpointId()
  );
  const [customMacros, setCustomMacros] = useState<DeckMacro[]>([]);
  const [macroSavings, setMacroSavings] = useState<number>(0);
  const [runningMacroId, setRunningMacroId] = useState<string | null>(null);
  const [macroEditorOpen, setMacroEditorOpen] = useState(false);
  const [editingMacro, setEditingMacro] = useState<DeckMacro | null>(null);
  const [deleteMacroTarget, setDeleteMacroTarget] = useState<DeckMacro | null>(null);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [rollbackTarget, setRollbackTarget] = useState<SceneCheckpoint | null>(null);
  const [pendingImportConfig, setPendingImportConfig] =
    useState<ExportedDeckConfig | null>(null);
  const [resetAllModalOpen, setResetAllModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toastTimersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (title: string, variant: ToastVariant = 'info', description?: string) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      const timer = window.setTimeout(() => {
        dismissToast(id);
      }, 3600);
      toastTimersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale]
  );

  const handleLocaleChange = useCallback((nextLocale: Locale) => {
    setLocale(nextLocale);
    void storageRef.current?.saveLocale(nextLocale);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    mockBridgeRef.current?.setLocale(locale);
    wsBridgeRef.current?.setLocale(locale);
  }, [locale]);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const activeBridge: BridgeAdapter =
    settings.bridgeMode === 'mock'
      ? mockBridgeRef.current!
      : wsBridgeRef.current!;

  const syncSceneFromBridge = useCallback(
    (bridge: BridgeAdapter, persistHistory: boolean = false) => {
      setSceneDigest(bridge.getSceneDigest());
      setSceneSnapshot(bridge.getSceneSnapshot());
      setWsState(bridge.getWsConnectionState());
      setBridgeLastError(bridge.getLastError());
      const nextCheckpoints = bridge.getCheckpoints();
      const nextActiveCpId = bridge.getActiveCheckpointId();
      setCheckpoints(nextCheckpoints);
      setActiveCheckpointId(nextActiveCpId);
      if (persistHistory && bridge.mode === 'mock') {
        void storageRef.current?.saveCheckpointHistory({
          checkpoints: nextCheckpoints,
          activeCheckpointId: nextActiveCpId,
        });
      }
    },
    []
  );

  // Hydrate persisted state from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    const storage = storageRef.current!;
    const mockBridge = mockBridgeRef.current!;
    const wsBridge = wsBridgeRef.current!;

    async function hydrate() {
      const [
        savedLocale,
        savedMode,
        savedSettings,
        savedEvents,
        savedScope,
        savedHistory,
        savedCustomMacros,
        savedMacroSavings,
        savedBridgeSettings,
      ] = await Promise.all([
        storage.getLocale(),
        storage.getUiMode(),
        storage.getSettings(),
        storage.getEvents(),
        storage.getContextScopeConfig(),
        storage.getCheckpointHistory(),
        storage.getCustomMacros(),
        storage.getMacroSavings(),
        storage.getBridgeSettings(),
      ]);

      if (cancelled) return;

      const resolvedLocale: Locale = savedLocale ?? 'uk';
      setLocale(resolvedLocale);
      document.documentElement.lang = resolvedLocale;
      mockBridge.setLocale(resolvedLocale);
      wsBridge.setLocale(resolvedLocale);
      if (!savedLocale) {
        await storage.saveLocale(resolvedLocale);
      }

      if (savedMode) {
        setWindowMode(savedMode);
        void window.blenderDeckDesktop?.setWindowMode(savedMode);
      }

      if (savedScope) {
        setContextScope(savedScope);
      } else {
        await storage.saveContextScopeConfig(DEFAULT_CONTEXT_SCOPE_CONFIG);
      }

      const resolvedBridgeSettings = savedBridgeSettings ?? DEFAULT_BRIDGE_SETTINGS;
      setBridgeSettings(resolvedBridgeSettings);
      mockBridge.applyBridgeSettings(resolvedBridgeSettings);
      wsBridge.applyBridgeSettings(resolvedBridgeSettings);
      if (!savedBridgeSettings) {
        await storage.saveBridgeSettings(DEFAULT_BRIDGE_SETTINGS);
      }

      if (savedHistory && savedHistory.checkpoints.length > 0) {
        mockBridge.hydrateCheckpoints(
          savedHistory.checkpoints,
          savedHistory.activeCheckpointId
        );
        mockBridge.applyBridgeSettings(resolvedBridgeSettings);
      } else {
        await storage.saveCheckpointHistory({
          checkpoints: mockBridge.getCheckpoints(),
          activeCheckpointId: mockBridge.getActiveCheckpointId(),
        });
      }

      setCustomMacros(savedCustomMacros);
      setMacroSavings(savedMacroSavings);

      if (savedSettings && savedSettings.initialized) {
        setSettings(savedSettings);
        setEvents(savedEvents);
        setSelectedEventId(savedEvents[0]?.id ?? null);
      } else {
        const seedEvents = createInitialSeedEvents(resolvedLocale);
        setSettings(DEFAULT_SETTINGS);
        setEvents(seedEvents);
        setSelectedEventId(seedEvents[0]?.id ?? null);
        await Promise.all([
          storage.saveSettings(DEFAULT_SETTINGS),
          storage.saveEvents(seedEvents),
        ]);
      }

      setSceneDigest(mockBridge.getSceneDigest());
      setSceneSnapshot(mockBridge.getSceneSnapshot());
      setCheckpoints(mockBridge.getCheckpoints());
      setActiveCheckpointId(mockBridge.getActiveCheckpointId());
      setHydrated(true);
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  // Subscribe to active bridge status changes
  useEffect(() => {
    if (!hydrated) return;

    const unsubscribe = activeBridge.onStatusChange((nextStatus, execution) => {
      setBridgeStatus(nextStatus);
      setActiveExecution(execution);
      syncSceneFromBridge(activeBridge, false);
    });

    if (activeBridge.mode === 'mock') {
      void activeBridge.connect().then(() => {
        setBridgeStatus(activeBridge.getStatus());
        syncSceneFromBridge(activeBridge, false);
      });
    } else {
      if (activeBridge.getWsConnectionState() === 'disconnected') {
        void activeBridge
          .connect(bridgeSettings.wsUrl)
          .then(() => {
            setBridgeStatus(activeBridge.getStatus());
            syncSceneFromBridge(activeBridge, false);
          })
          .catch(() => {
            setBridgeStatus(activeBridge.getStatus());
            syncSceneFromBridge(activeBridge, false);
          });
      } else {
        setBridgeStatus(activeBridge.getStatus());
        syncSceneFromBridge(activeBridge, false);
      }
    }

    return () => {
      unsubscribe();
    };
  }, [activeBridge, hydrated, syncSceneFromBridge]);

  const updateSettings = useCallback((patch: Partial<DeckSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void storageRef.current?.saveSettings(next);
      return next;
    });
  }, []);

  const handleSaveBridgeSettings = useCallback(
    (next: BridgeSettings, showToast: boolean = true) => {
      setBridgeSettings(next);
      void storageRef.current?.saveBridgeSettings(next);
      mockBridgeRef.current?.applyBridgeSettings(next);
      wsBridgeRef.current?.applyBridgeSettings(next);
      updateSettings({ wsUrl: next.wsUrl });

      if (activeBridge.mode === 'mock') {
        syncSceneFromBridge(activeBridge, true);
      } else {
        syncSceneFromBridge(activeBridge, false);
      }

      if (showToast) {
        pushToast(
          t('toasts.bridgeSaved'),
          'success',
          t('toasts.bridgeSavedDesc', { url: next.wsUrl, timeout: next.timeoutMs })
        );
      }
    },
    [activeBridge, pushToast, syncSceneFromBridge, t, updateSettings]
  );

  const handleContextScopeChange = useCallback((next: ContextScopeConfig) => {
    setContextScope(next);
    void storageRef.current?.saveContextScopeConfig(next);
  }, []);

  const setAndPersistWindowMode = useCallback((mode: WindowMode) => {
    setWindowMode(mode);
    void storageRef.current?.saveUiMode(mode);
    void window.blenderDeckDesktop?.setWindowMode(mode);
  }, []);

  const toggleWindowMode = useCallback(() => {
    setWindowMode((prev) => {
      const next: WindowMode = prev === 'deck' ? 'hud' : 'deck';
      void storageRef.current?.saveUiMode(next);
      void window.blenderDeckDesktop?.setWindowMode(next);
      return next;
    });
  }, []);

  const togglePin = useCallback(() => {
    setSettings((prev) => {
      const nextAlwaysOnTop = !prev.alwaysOnTop;
      const next = { ...prev, alwaysOnTop: nextAlwaysOnTop };
      void storageRef.current?.saveSettings(next);
      void window.blenderDeckDesktop?.setAlwaysOnTop(nextAlwaysOnTop);
      pushToast(nextAlwaysOnTop ? t('toasts.pinOn') : t('toasts.pinOff'), 'info');
      return next;
    });
  }, [pushToast, t]);

  useEffect(() => {
    const desktop = window.blenderDeckDesktop;
    if (!desktop?.onTrayModeChange) return;
    return desktop.onTrayModeChange((mode) => {
      setWindowMode(mode);
      void storageRef.current?.saveUiMode(mode);
    });
  }, []);

  const handleBridgeModeChange = useCallback(
    (mode: BridgeMode) => {
      if (mode === settings.bridgeMode) return;
      setLastPingMs(null);
      updateSettings({ bridgeMode: mode });
      if (mode === 'websocket') {
        pushToast(
          t('toasts.wsSelected', { url: bridgeSettings.wsUrl }),
          'info',
          t('toasts.wsSelectedDesc')
        );
      } else {
        void wsBridgeRef.current?.disconnect();
        pushToast(
          t('toasts.mockSelected'),
          'success',
          t('toasts.mockSelectedDesc')
        );
      }
    },
    [bridgeSettings.wsUrl, settings.bridgeMode, t, updateSettings, pushToast]
  );

  const handleConnectWs = useCallback(
    async (url: string) => {
      if (isConnectingWs) return;
      setIsConnectingWs(true);
      const wsBridge = wsBridgeRef.current!;
      try {
        await wsBridge.connect(url);
        setBridgeStatus(wsBridge.getStatus());
        syncSceneFromBridge(wsBridge, false);
        pushToast(t('toasts.wsConnected'), 'success', url);
      } catch (error) {
        setBridgeStatus(wsBridge.getStatus());
        syncSceneFromBridge(wsBridge, false);
        pushToast(
          t('toasts.wsUnreachable'),
          'warning',
          error instanceof Error
            ? error.message
            : t('toasts.wsUnreachableFallback', { url })
        );
      } finally {
        setIsConnectingWs(false);
      }
    },
    [isConnectingWs, pushToast, syncSceneFromBridge, t]
  );

  const handleDisconnectWs = useCallback(async () => {
    const wsBridge = wsBridgeRef.current!;
    await wsBridge.disconnect();
    setLastPingMs(null);
    setBridgeStatus(wsBridge.getStatus());
    syncSceneFromBridge(wsBridge, false);
    pushToast(t('toasts.wsDisconnected'), 'info');
  }, [pushToast, syncSceneFromBridge, t]);

  const handlePing = useCallback(async () => {
    if (isPinging) return;
    setIsPinging(true);
    try {
      const rtt = await activeBridge.ping();
      setLastPingMs(rtt);
      pushToast(
        t('toasts.pingOk', { ms: rtt }),
        'success',
        activeBridge.mode === 'mock'
          ? t('toasts.pingMockDesc')
          : bridgeSettings.wsUrl
      );
    } catch (error) {
      setLastPingMs(null);
      syncSceneFromBridge(activeBridge, false);
      pushToast(
        t('toasts.pingFail'),
        'error',
        error instanceof Error ? error.message : t('toasts.pingFailFallback')
      );
    } finally {
      setIsPinging(false);
    }
  }, [
    activeBridge,
    bridgeSettings.wsUrl,
    isPinging,
    pushToast,
    syncSceneFromBridge,
    t,
  ]);

  const handleToggleDryRun = useCallback(() => {
    const nextDryRun = !settings.dryRun;
    updateSettings({ dryRun: nextDryRun });
    pushToast(
      nextDryRun ? t('toasts.dryRunOn') : t('toasts.dryRunOff'),
      nextDryRun ? 'warning' : 'info',
      nextDryRun ? t('toasts.dryRunOnDesc') : t('toasts.dryRunOffDesc')
    );
  }, [settings.dryRun, t, updateSettings, pushToast]);

  const appendEvent = useCallback(
    (event: BridgeEvent, persistHistory: boolean = false) => {
      setEvents((prev) => [event, ...prev]);
      setSelectedEventId(event.id);
      syncSceneFromBridge(activeBridge, persistHistory);
      void storageRef.current?.saveEvent(event);
    },
    [activeBridge, syncSceneFromBridge]
  );

  useEffect(() => {
    const ws = wsBridgeRef.current;
    if (!ws) return;
    return ws.onExternalEvent((evt) => {
      appendEvent(evt, false);
    });
  }, [appendEvent]);

  const handleCopyWithToast = useCallback(
    async (text: string, title: string, description?: string) => {
      const ok = await copyTextSafe(text);
      if (ok) {
        pushToast(title, 'success', description);
      } else {
        pushToast(t('toasts.copyFail'), 'error');
      }
    },
    [pushToast, t]
  );

  const handleExportConfig = useCallback(() => {
    const payload = buildExportedConfigPayload(
      bridgeSettings,
      contextScope,
      customMacros
    );
    triggerConfigJsonDownload(payload);
    pushToast(
      t('toasts.configExported'),
      'success',
      t('toasts.configExportedDesc', { count: customMacros.length })
    );
  }, [bridgeSettings, contextScope, customMacros, pushToast, t]);

  const handleConfirmImportConfig = useCallback(async () => {
    if (!pendingImportConfig) return;
    const imported = pendingImportConfig;
    setPendingImportConfig(null);

    const storage = storageRef.current!;
    setBridgeSettings(imported.bridgeSettings);
    setContextScope(imported.contextScope);
    setCustomMacros(imported.customMacros);

    mockBridgeRef.current?.applyBridgeSettings(imported.bridgeSettings);
    wsBridgeRef.current?.applyBridgeSettings(imported.bridgeSettings);
    updateSettings({ wsUrl: imported.bridgeSettings.wsUrl });

    await Promise.all([
      storage.saveBridgeSettings(imported.bridgeSettings),
      storage.saveContextScopeConfig(imported.contextScope),
      storage.saveCustomMacros(imported.customMacros),
    ]);

    syncSceneFromBridge(activeBridge, activeBridge.mode === 'mock');
    pushToast(
      t('toasts.configImported'),
      'success',
      t('toasts.configImportedDesc', { count: imported.customMacros.length })
    );
  }, [
    activeBridge,
    pendingImportConfig,
    pushToast,
    syncSceneFromBridge,
    t,
    updateSettings,
  ]);

  const handleConfirmResetAll = useCallback(async () => {
    setResetAllModalOpen(false);
    const storage = storageRef.current!;
    const mockBridge = mockBridgeRef.current!;
    const wsBridge = wsBridgeRef.current!;

    await wsBridge.disconnect();
    await storage.clearAllData();

    mockBridge.resetToDefaults(locale);
    wsBridge.applyBridgeSettings(DEFAULT_BRIDGE_SETTINGS);

    const freshEvents = createInitialSeedEvents(locale);
    const freshCheckpoints = mockBridge.getCheckpoints();
    const freshActiveCpId = mockBridge.getActiveCheckpointId();

    setWindowMode('deck');
    setSettings(DEFAULT_SETTINGS);
    setBridgeSettings(DEFAULT_BRIDGE_SETTINGS);
    setContextScope(DEFAULT_CONTEXT_SCOPE_CONFIG);
    setEvents(freshEvents);
    setSelectedEventId(freshEvents[0]?.id ?? null);
    setCustomMacros([]);
    setMacroSavings(0);
    setLastPingMs(null);
    setFilter('all');

    await Promise.all([
      storage.saveLocale(locale),
      storage.saveUiMode('deck'),
      storage.saveSettings(DEFAULT_SETTINGS),
      storage.saveBridgeSettings(DEFAULT_BRIDGE_SETTINGS),
      storage.saveContextScopeConfig(DEFAULT_CONTEXT_SCOPE_CONFIG),
      storage.saveEvents(freshEvents),
      storage.saveCheckpointHistory({
        checkpoints: freshCheckpoints,
        activeCheckpointId: freshActiveCpId,
      }),
      storage.saveCustomMacros([]),
      storage.saveMacroSavings(0),
    ]);

    syncSceneFromBridge(mockBridge, false);
    pushToast(t('toasts.resetAll'), 'info', t('toasts.resetAllDesc'));
  }, [locale, pushToast, syncSceneFromBridge, t]);

  const handleSimulateOk = useCallback(async () => {
    if (activeExecution) return;
    try {
      const event = await activeBridge.simulateStepOk(settings.dryRun);
      appendEvent(event, !settings.dryRun);
      pushToast(
        settings.dryRun ? t('toasts.stepDryOk') : t('toasts.stepOk'),
        'success',
        `${event.durationMs} ${t('common.ms')} · +${event.tokensDelta} ${t('common.tok')}`
      );
    } catch (error) {
      pushToast(
        t('toasts.bridgeUnavailable'),
        'error',
        error instanceof Error ? error.message : t('toasts.stepFailFallback')
      );
    }
  }, [activeBridge, activeExecution, appendEvent, pushToast, settings.dryRun, t]);

  const handleSimulateError = useCallback(async () => {
    if (activeExecution) return;
    try {
      const event = await activeBridge.simulateStepError(settings.dryRun);
      appendEvent(event, false);
      pushToast(
        t('toasts.apiErrorTitle'),
        'error',
        event.errorSummary ?? t('toasts.apiErrorFallback')
      );
    } catch (error) {
      pushToast(
        t('toasts.bridgeUnavailable'),
        'error',
        error instanceof Error ? error.message : t('toasts.simErrorFailFallback')
      );
    }
  }, [activeBridge, activeExecution, appendEvent, pushToast, settings.dryRun, t]);

  const handleRunMacro = useCallback(
    async (macro: DeckMacro) => {
      if (activeExecution) return;
      setRunningMacroId(macro.id);
      try {
        const event = await activeBridge.runMacro(macro, settings.dryRun);
        appendEvent(event, !settings.dryRun);
        if (!settings.dryRun) {
          setMacroSavings((prev) => {
            const next = prev + macro.estimatedSavedTokens;
            void storageRef.current?.saveMacroSavings(next);
            return next;
          });
        }
        pushToast(
          settings.dryRun
            ? t('toasts.macroDryRun', { name: macro.name })
            : t('toasts.macroRun', { name: macro.name }),
          settings.dryRun ? 'warning' : 'success',
          settings.dryRun
            ? t('toasts.macroDryDesc')
            : t('toasts.macroRunDesc', { tokens: macro.estimatedSavedTokens })
        );
      } catch (error) {
        pushToast(
          t('toasts.macroFail'),
          'error',
          error instanceof Error ? error.message : t('toasts.bridgeDisconnected')
        );
      } finally {
        setRunningMacroId(null);
      }
    },
    [activeBridge, activeExecution, appendEvent, pushToast, settings.dryRun, t]
  );

  const handleSaveMacro = useCallback(
    (payload: MacroFormPayload) => {
      setCustomMacros((prev) => {
        let next: DeckMacro[];
        if (payload.id) {
          next = prev.map((item) =>
            item.id === payload.id
              ? {
                  ...item,
                  name: payload.name,
                  description: payload.description,
                  category: payload.category,
                  estimatedSavedTokens: payload.estimatedSavedTokens,
                  code: payload.code,
                }
              : item
          );
        } else {
          const created: DeckMacro = {
            id: `macro_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: payload.name,
            description: payload.description,
            category: payload.category,
            estimatedSavedTokens: payload.estimatedSavedTokens,
            code: payload.code,
            isBuiltIn: false,
          };
          next = [created, ...prev];
        }
        void storageRef.current?.saveCustomMacros(next);
        return next;
      });

      setMacroEditorOpen(false);
      setEditingMacro(null);
      pushToast(
        payload.id ? t('toasts.macroUpdated') : t('toasts.macroCreated'),
        'success',
        payload.name
      );
    },
    [pushToast, t]
  );

  const handleDuplicateMacro = useCallback(
    (macro: DeckMacro) => {
      const cloned: DeckMacro = {
        ...macro,
        id: `macro_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${macro.name} ${t('toasts.macroCopySuffix')}`,
        isBuiltIn: false,
      };
      setCustomMacros((prev) => {
        const next = [cloned, ...prev];
        void storageRef.current?.saveCustomMacros(next);
        return next;
      });
      pushToast(
        t('toasts.macroDuplicated'),
        'info',
        t('toasts.macroDuplicatedDesc')
      );
    },
    [pushToast, t]
  );

  const handleConfirmDeleteMacro = useCallback(() => {
    if (!deleteMacroTarget) return;
    const removed = deleteMacroTarget;
    setDeleteMacroTarget(null);
    setCustomMacros((prev) => {
      const next = prev.filter((item) => item.id !== removed.id);
      void storageRef.current?.saveCustomMacros(next);
      return next;
    });
    pushToast(t('toasts.macroDeleted'), 'info', removed.name);
  }, [deleteMacroTarget, pushToast, t]);

  const handleUndo = useCallback(async () => {
    if (activeExecution) return;
    try {
      const event = await activeBridge.triggerUndo(settings.dryRun);
      appendEvent(event, !settings.dryRun);
      pushToast(
        settings.dryRun ? t('toasts.undoDry') : t('toasts.undoOk'),
        settings.dryRun ? 'warning' : 'success',
        event.summary
      );
    } catch (error) {
      const isStart = error instanceof HistoryStartError;
      const message =
        error instanceof Error ? error.message : t('toasts.bridgeDisconnected');
      pushToast(
        isStart ? t('toasts.undoStartReached') : t('toasts.undoFail'),
        isStart ? 'info' : 'error',
        message
      );
    }
  }, [activeBridge, activeExecution, appendEvent, pushToast, settings.dryRun, t]);

  const handleCreateManualCheckpoint = useCallback(
    async (title: string) => {
      if (activeExecution) return;
      try {
        const checkpoint = await activeBridge.createManualCheckpoint(title);
        syncSceneFromBridge(activeBridge, true);
        pushToast(
          t('toasts.cpCreated', { rev: checkpoint.revision }),
          'success',
          `${checkpoint.title} · ${checkpoint.objectsSnapshot.length} ${t('common.objectsShort')}`
        );
      } catch (error) {
        pushToast(
          t('toasts.cpFailed'),
          'error',
          error instanceof Error ? error.message : t('toasts.bridgeDisconnected')
        );
      }
    },
    [activeBridge, activeExecution, pushToast, syncSceneFromBridge, t]
  );

  const handleConfirmRollback = useCallback(async () => {
    if (!rollbackTarget || activeExecution) return;
    const target = rollbackTarget;
    setRollbackTarget(null);
    try {
      const { event } = await activeBridge.rollbackToCheckpoint(
        target.id,
        settings.dryRun
      );
      appendEvent(event, !settings.dryRun);
      pushToast(
        settings.dryRun
          ? t('toasts.rollbackDry', { rev: target.revision })
          : t('toasts.rollbackOk', { rev: target.revision }),
        settings.dryRun ? 'warning' : 'success',
        `${target.title} · ${target.objectsSnapshot.length} ${t('common.objectsShort')}`
      );
    } catch (error) {
      pushToast(
        t('toasts.rollbackFail'),
        'error',
        error instanceof Error ? error.message : t('toasts.rollbackFail')
      );
    }
  }, [
    activeBridge,
    activeExecution,
    appendEvent,
    pushToast,
    rollbackTarget,
    settings.dryRun,
    t,
  ]);

  const handleCapturePreview = useCallback(async () => {
    if (activeExecution) return;
    try {
      const event = await activeBridge.capturePreview2x2(settings.dryRun);
      appendEvent(event, false);
      updateSettings({ previewExpanded: true });
      pushToast(
        t('toasts.previewCaptured'),
        'success',
        t('toasts.previewCapturedDesc', { ms: event.durationMs })
      );
    } catch (error) {
      pushToast(
        t('toasts.previewFailed'),
        'error',
        error instanceof Error ? error.message : t('toasts.bridgeDisconnected')
      );
    }
  }, [
    activeBridge,
    activeExecution,
    appendEvent,
    pushToast,
    settings.dryRun,
    t,
    updateSettings,
  ]);

  const handleRefreshScene = useCallback(async () => {
    if (activeBridge.mode === 'websocket' && activeBridge instanceof WebSocketBridgeAdapter) {
      try {
        await activeBridge.refreshScene();
      } catch {
        // Ignore and show current cached/error state
      }
    }
    syncSceneFromBridge(activeBridge, false);
    const snap = activeBridge.getSceneSnapshot();
    pushToast(
      t('toasts.sceneSynced'),
      'info',
      t('toasts.sceneSyncedDesc', {
        count: snap.objects.length,
        rev: snap.revision,
      })
    );
  }, [activeBridge, pushToast, syncSceneFromBridge, t]);

  const handleToggleViewportSelection = useCallback(
    (objectId: string) => {
      const nextSnap = activeBridge.toggleObjectViewportSelection(objectId);
      setSceneSnapshot(nextSnap);
    },
    [activeBridge]
  );

  const handleApplyContextScope = useCallback(
    async (
      config: ContextScopeConfig,
      digestText: string,
      tokenStats: TokenEstimateStats
    ) => {
      if (activeExecution) return;
      try {
        const event = await activeBridge.applyContextScope(
          config,
          digestText,
          tokenStats,
          settings.dryRun
        );
        appendEvent(event, false);
        if (!settings.dryRun) {
          updateSettings({ activeDigestTokens: tokenStats.digestTokens });
        }
        pushToast(
          settings.dryRun ? t('toasts.scopeDry') : t('toasts.scopeSent'),
          settings.dryRun ? 'warning' : 'success',
          `~${tokenStats.digestTokens} ${t('common.tok')} · ${t('context.savingsPrefix', { percent: tokenStats.savingsPercent })}`
        );
      } catch (error) {
        pushToast(
          t('toasts.scopeFailed'),
          'error',
          error instanceof Error ? error.message : t('toasts.bridgeDisconnected')
        );
      }
    },
    [
      activeBridge,
      activeExecution,
      appendEvent,
      pushToast,
      settings.dryRun,
      t,
      updateSettings,
    ]
  );

  const handleConfirmClearLogs = useCallback(async () => {
    setClearModalOpen(false);
    setEvents([]);
    setSelectedEventId(null);
    await storageRef.current?.clearEvents();
    pushToast(t('toasts.logsCleared'), 'info');
  }, [pushToast, t]);

  const handleCopyErrorForAi = useCallback(
    (event: BridgeEvent) => {
      const payload = [
        t('aiError.header'),
        `${t('aiError.toolLabel')} ${event.tool}${event.dryRun ? ` (${t('common.dryRun')})` : ''}`,
        `${t('aiError.blenderVersionLabel')} ${sceneDigest.blenderVersion}`,
        `${t('aiError.summaryLabel')} ${event.errorSummary ?? event.summary}`,
        '',
        t('aiError.codeLabel'),
        '```python',
        event.code,
        '```',
        '',
        t('aiError.tracebackLabel'),
        '```text',
        event.traceback ?? t('aiError.noTraceback'),
        '```',
      ].join('\n');

      void handleCopyWithToast(
        payload,
        t('toasts.errorCopied'),
        t('toasts.errorCopiedDesc')
      );
    },
    [handleCopyWithToast, sceneDigest.blenderVersion, t]
  );

  // Global keyboard shortcuts strictly via physical e.code (works on UA and EN layouts)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (!event.altKey || event.ctrlKey || event.metaKey) return;

      if (event.code === 'KeyH') {
        event.preventDefault();
        toggleWindowMode();
      } else if (event.code === 'KeyP') {
        event.preventDefault();
        togglePin();
      } else if (event.code === 'KeyZ') {
        event.preventDefault();
        void handleUndo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, togglePin, toggleWindowMode]);

  const allMacros = useMemo(
    () => [
      ...customMacros,
      ...BUILT_IN_MACROS.map((macro) => {
        const keys = BUILT_IN_MACRO_KEYS[macro.id];
        if (!keys) return macro;
        return {
          ...macro,
          name: t(keys.name),
          description: t(keys.description),
        };
      }),
    ],
    [customMacros, t]
  );

  const computedDefaultDigestTokens = useMemo(() => {
    const filtered = filterSceneObjects(
      sceneSnapshot.collections,
      sceneSnapshot.objects,
      contextScope
    );
    const digest = buildSceneDigest(
      sceneSnapshot.collections,
      filtered,
      contextScope
    );
    return estimateTokenStats(digest, filtered).digestTokens;
  }, [sceneSnapshot.collections, sceneSnapshot.objects, contextScope]);

  const hudTokens =
    settings.activeDigestTokens ??
    sceneDigest.activeDigestTokens ??
    computedDefaultDigestTokens;

  const isBusy = activeExecution !== null;
  const isDesktop =
    typeof window !== 'undefined' &&
    Boolean(window.blenderDeckDesktop?.isDesktopApp);

  const shortcutStrip = (
    <div
      aria-label={t('shortcuts.ariaLabel')}
      className={
        isDesktop
          ? 'shrink-0 border-t border-[#1E2432] bg-[#0E1117] px-3 py-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-0.5 text-[10.5px] text-[#6E788C] whitespace-nowrap'
          : 'fixed bottom-3 left-1/2 -translate-x-1/2 z-10 pointer-events-none flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-[#6E788C] whitespace-nowrap'
      }
    >
      <span>
        <kbd className="font-mono text-[#9EA8BC]">Alt+H</kbd>{' '}
        {t('shortcuts.hudPanel')}
      </span>
      <span aria-hidden="true">·</span>
      <span>
        <kbd className="font-mono text-[#9EA8BC]">Alt+P</kbd>{' '}
        {t('shortcuts.alwaysOnTop')}
      </span>
      <span aria-hidden="true">·</span>
      <span>
        <kbd className="font-mono text-[#9EA8BC]">Alt+Z</kbd>{' '}
        {t('shortcuts.aiUndo')}
      </span>
    </div>
  );

  return (
    <I18nProvider locale={locale} onChangeLocale={handleLocaleChange}>
      <div
        className="min-h-screen w-full bg-[#0B0D11] text-[#E6EAF2] relative overflow-hidden"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(148, 163, 184, 0.08) 1px, transparent 0)',
          backgroundSize: '24px 24px',
        }}
      >
        <main className="w-full min-h-screen relative">
          <FloatingWindow
            mode={windowMode}
            ariaLabel={
              windowMode === 'hud'
                ? t('hud.ariaLabel')
                : t('header.deckAriaLabel')
            }
            resizeAriaLabel={
              windowMode === 'hud'
                ? t('hud.resizeHudAria')
                : t('header.resizeWindowAria')
            }
            savedDeckRect={settings.deckRect}
            savedHudRect={settings.hudRect}
            onCommitDeckRect={(rect) => updateSettings({ deckRect: rect })}
            onCommitHudRect={(rect) => updateSettings({ hudRect: rect })}
          >
            {({ onDragStart, onResetLayout, isDragging }) =>
              windowMode === 'hud' ? (
                <CompactHud
                  status={bridgeStatus}
                  activeExecution={activeExecution}
                  lastEvent={events[0] ?? null}
                  totalTokens={hudTokens}
                  alwaysOnTop={settings.alwaysOnTop}
                  dryRun={settings.dryRun}
                  isBusy={isBusy}
                  isDragging={isDragging}
                  onUndo={() => void handleUndo()}
                  onCapturePreview={() => void handleCapturePreview()}
                  onTogglePin={togglePin}
                  onExpand={() => setAndPersistWindowMode('deck')}
                  onDragStart={onDragStart}
                  onResetWindow={onResetLayout}
                />
              ) : (
                <>
                  <DeckHeader
                    bridgeMode={settings.bridgeMode}
                    dryRun={settings.dryRun}
                    alwaysOnTop={settings.alwaysOnTop}
                    activeTab={settings.activeTab}
                    isDragging={isDragging}
                    onBridgeModeChange={handleBridgeModeChange}
                    onToggleDryRun={handleToggleDryRun}
                    onTogglePin={togglePin}
                    onCollapseToHud={() => setAndPersistWindowMode('hud')}
                    onTabChange={(tab: DeckTab) =>
                      updateSettings({ activeTab: tab })
                    }
                    onDragStart={onDragStart}
                    onResetWindow={onResetLayout}
                  />

                  {settings.activeTab === 'feed' ? (
                    <LiveFeedView
                      events={events}
                      selectedEventId={selectedEventId}
                      filter={filter}
                      activeExecution={activeExecution}
                      dryRun={settings.dryRun}
                      sceneDigest={sceneDigest}
                      currentSceneObjects={sceneSnapshot.objects}
                      previewExpanded={settings.previewExpanded}
                      leftPaneWidth={
                        settings.feedLeftWidth ?? DEFAULT_FEED_LEFT_WIDTH
                      }
                      previewPaneHeight={
                        settings.feedPreviewHeight ?? DEFAULT_FEED_PREVIEW_HEIGHT
                      }
                      onSelectEvent={setSelectedEventId}
                      onFilterChange={setFilter}
                      onSimulateOk={() => void handleSimulateOk()}
                      onSimulateError={() => void handleSimulateError()}
                      onRequestClearLogs={() => setClearModalOpen(true)}
                      onCapturePreview={() => void handleCapturePreview()}
                      onTogglePreviewExpanded={() =>
                        updateSettings({
                          previewExpanded: !settings.previewExpanded,
                        })
                      }
                      onSetPreviewExpanded={(expanded) =>
                        updateSettings({ previewExpanded: expanded })
                      }
                      onLeftPaneWidthChange={(width) =>
                        updateSettings({ feedLeftWidth: width })
                      }
                      onPreviewPaneHeightChange={(height) =>
                        updateSettings({ feedPreviewHeight: height })
                      }
                      onCopyCode={(evt) =>
                        void handleCopyWithToast(
                          evt.code,
                          t('toasts.codeCopied'),
                          `${evt.tool} · ${evt.timestamp}`
                        )
                      }
                      onCopyErrorForAi={handleCopyErrorForAi}
                    />
                  ) : settings.activeTab === 'context' ? (
                <ContextView
                  snapshot={sceneSnapshot}
                  config={contextScope}
                  dryRun={settings.dryRun}
                  isBusy={isBusy}
                  onChangeConfig={handleContextScopeChange}
                  onRefreshScene={handleRefreshScene}
                  onToggleViewportSelection={handleToggleViewportSelection}
                  onCopyDigest={(text) =>
                    void handleCopyWithToast(
                      text,
                      t('toasts.digestCopied'),
                      t('toasts.digestCopiedDesc')
                    )
                  }
                  onApplyScope={(cfg, digest, stats) =>
                    void handleApplyContextScope(cfg, digest, stats)
                  }
                />
              ) : settings.activeTab === 'history' ? (
                <HistoryView
                  checkpoints={checkpoints}
                  activeCheckpointId={activeCheckpointId}
                  dryRun={settings.dryRun}
                  isBusy={isBusy}
                  onCreateManualCheckpoint={(title) =>
                    void handleCreateManualCheckpoint(title)
                  }
                  onRequestRollback={(cp) => setRollbackTarget(cp)}
                />
              ) : settings.activeTab === 'macros' ? (
                <MacrosView
                  macros={allMacros}
                  totalSavedTokens={macroSavings}
                  runningMacroId={runningMacroId}
                  dryRun={settings.dryRun}
                  isBusy={isBusy}
                  onRunMacro={(macro) => void handleRunMacro(macro)}
                  onOpenNewMacro={() => {
                    setEditingMacro(null);
                    setMacroEditorOpen(true);
                  }}
                  onEditMacro={(macro) => {
                    setEditingMacro(macro);
                    setMacroEditorOpen(true);
                  }}
                  onDuplicateMacro={handleDuplicateMacro}
                  onRequestDeleteMacro={(macro) => setDeleteMacroTarget(macro)}
                  onCopyText={(text, title, desc) =>
                    void handleCopyWithToast(text, title, desc)
                  }
                />
              ) : settings.activeTab === 'analytics' ? (
                <TokenAnalyticsView
                  events={events}
                  macroSavings={macroSavings}
                  dryRun={settings.dryRun}
                />
              ) : (
                <BridgeView
                  bridgeMode={settings.bridgeMode}
                  wsState={wsState}
                  lastError={bridgeLastError}
                  lastPingMs={lastPingMs}
                  isPinging={isPinging}
                  isConnecting={isConnectingWs}
                  bridgeSettings={bridgeSettings}
                  checkpoints={checkpoints}
                  customMacroCount={customMacros.length}
                  dryRun={settings.dryRun}
                  onBridgeModeChange={handleBridgeModeChange}
                  onConnectWs={(url) => void handleConnectWs(url)}
                  onDisconnectWs={() => void handleDisconnectWs()}
                  onPing={() => void handlePing()}
                  onSaveBridgeSettings={handleSaveBridgeSettings}
                  onExportConfig={handleExportConfig}
                  onRequestImportConfig={(cfg) => setPendingImportConfig(cfg)}
                  onImportError={(msg) =>
                    pushToast(t('toasts.importError'), 'error', msg)
                  }
                  onRequestResetAll={() => setResetAllModalOpen(true)}
                  onCopyProtocol={(text) =>
                    void handleCopyWithToast(
                      text,
                      t('toasts.protocolCopied'),
                      t('toasts.protocolCopiedDesc')
                    )
                  }
                />
              )}
                  {isDesktop && shortcutStrip}
                </>
              )
            }
          </FloatingWindow>

          {!isDesktop && shortcutStrip}
        </main>

        <ConfirmModal
          isOpen={clearModalOpen}
          title={t('modals.clearTitle')}
          description={t('modals.clearDesc')}
          confirmLabel={t('modals.clearConfirm')}
          onConfirm={() => void handleConfirmClearLogs()}
          onCancel={() => setClearModalOpen(false)}
        />

        <ConfirmModal
          isOpen={rollbackTarget !== null}
          title={
            rollbackTarget
              ? t('modals.rollbackTitle', { rev: rollbackTarget.revision })
              : ''
          }
          description={
            rollbackTarget
              ? settings.dryRun
                ? t('modals.rollbackDryDesc', {
                    title: rollbackTarget.title,
                    count: rollbackTarget.objectsSnapshot.length,
                  })
                : t('modals.rollbackLiveDesc', {
                    title: rollbackTarget.title,
                    count: rollbackTarget.objectsSnapshot.length,
                  })
              : ''
          }
          confirmLabel={
            rollbackTarget
              ? t('modals.rollbackConfirm', { rev: rollbackTarget.revision })
              : t('modals.rollbackConfirmFallback')
          }
          danger={false}
          onConfirm={() => void handleConfirmRollback()}
          onCancel={() => setRollbackTarget(null)}
        />

        <ConfirmModal
          isOpen={deleteMacroTarget !== null}
          title={t('modals.deleteMacroTitle')}
          description={
            deleteMacroTarget
              ? t('modals.deleteMacroDesc', { name: deleteMacroTarget.name })
              : ''
          }
          confirmLabel={t('modals.deleteMacroConfirm')}
          onConfirm={handleConfirmDeleteMacro}
          onCancel={() => setDeleteMacroTarget(null)}
        />

        <ConfirmModal
          isOpen={pendingImportConfig !== null}
          title={t('modals.importTitle')}
          description={
            pendingImportConfig
              ? t('modals.importDesc', {
                  url: pendingImportConfig.bridgeSettings.wsUrl,
                  max: pendingImportConfig.bridgeSettings.maxAutoCheckpoints,
                  count: pendingImportConfig.customMacros.length,
                })
              : ''
          }
          confirmLabel={t('modals.importConfirm')}
          danger={false}
          onConfirm={() => void handleConfirmImportConfig()}
          onCancel={() => setPendingImportConfig(null)}
        />

        <ConfirmModal
          isOpen={resetAllModalOpen}
          title={t('modals.resetAllTitle')}
          description={t('modals.resetAllDesc')}
          confirmLabel={t('modals.resetAllConfirm')}
          danger
          onConfirm={() => void handleConfirmResetAll()}
          onCancel={() => setResetAllModalOpen(false)}
        />

        <MacroEditorModal
          isOpen={macroEditorOpen}
          initialMacro={editingMacro}
          onSave={handleSaveMacro}
          onCancel={() => {
            setMacroEditorOpen(false);
            setEditingMacro(null);
          }}
        />

        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    </I18nProvider>
  );
}
