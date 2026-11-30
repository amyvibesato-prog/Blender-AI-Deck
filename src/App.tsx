import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ContextView } from './components/deck/ContextView';
import { DeckHeader } from './components/deck/DeckHeader';
import { HistoryView } from './components/deck/HistoryView';
import { LiveFeedView } from './components/deck/LiveFeedView';
import {
  MacroEditorModal,
  type MacroFormPayload,
} from './components/deck/MacroEditorModal';
import { MacrosView } from './components/deck/MacrosView';
import { PlaceholderView } from './components/deck/PlaceholderView';
import { CompactHud } from './components/hud/CompactHud';
import { ConfirmModal } from './components/ui/ConfirmModal';
import { ToastContainer } from './components/ui/ToastContainer';
import type { BridgeAdapter } from './bridge/BridgeAdapter';
import {
  createInitialSeedEvents,
  MockBridgeAdapter,
} from './bridge/MockBridgeAdapter';
import {
  DEFAULT_WS_BRIDGE_URL,
  WebSocketBridgeAdapter,
} from './bridge/WebSocketBridgeAdapter';
import { BUILT_IN_MACROS } from './data/blKitCatalog';
import { IndexedDBAdapter } from './storage/IndexedDBAdapter';
import type {
  ActiveExecution,
  BridgeConnectionStatus,
  BridgeEvent,
  BridgeMode,
  ContextScopeConfig,
  DeckMacro,
  DeckSettings,
  DeckTab,
  EventFilterType,
  SceneCheckpoint,
  SceneDigestSummary,
  SceneSnapshot,
  ToastItem,
  ToastVariant,
  TokenEstimateStats,
  WindowMode,
} from './types';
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
  previewExpanded: false,
  initialized: true,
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
  const storageRef = useRef<IndexedDBAdapter | null>(null);
  if (!storageRef.current) {
    storageRef.current = new IndexedDBAdapter();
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
  const [windowMode, setWindowMode] = useState<WindowMode>('deck');
  const [settings, setSettings] = useState<DeckSettings>(DEFAULT_SETTINGS);
  const [contextScope, setContextScope] = useState<ContextScopeConfig>(
    DEFAULT_CONTEXT_SCOPE_CONFIG
  );
  const [events, setEvents] = useState<BridgeEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [filter, setFilter] = useState<EventFilterType>('all');
  const [bridgeStatus, setBridgeStatus] = useState<BridgeConnectionStatus>('idle');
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

    async function hydrate() {
      const [
        savedMode,
        savedSettings,
        savedEvents,
        savedScope,
        savedHistory,
        savedCustomMacros,
        savedMacroSavings,
      ] = await Promise.all([
        storage.getUiMode(),
        storage.getSettings(),
        storage.getEvents(),
        storage.getContextScopeConfig(),
        storage.getCheckpointHistory(),
        storage.getCustomMacros(),
        storage.getMacroSavings(),
      ]);

      if (cancelled) return;

      if (savedMode) {
        setWindowMode(savedMode);
      }

      if (savedScope) {
        setContextScope(savedScope);
      } else {
        await storage.saveContextScopeConfig(DEFAULT_CONTEXT_SCOPE_CONFIG);
      }

      if (savedHistory && savedHistory.checkpoints.length > 0) {
        mockBridge.hydrateCheckpoints(
          savedHistory.checkpoints,
          savedHistory.activeCheckpointId
        );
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
        const seedEvents = createInitialSeedEvents();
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

    void activeBridge.connect().then(() => {
      setBridgeStatus(activeBridge.getStatus());
      syncSceneFromBridge(activeBridge, false);
    });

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

  const handleContextScopeChange = useCallback((next: ContextScopeConfig) => {
    setContextScope(next);
    void storageRef.current?.saveContextScopeConfig(next);
  }, []);

  const setAndPersistWindowMode = useCallback((mode: WindowMode) => {
    setWindowMode(mode);
    void storageRef.current?.saveUiMode(mode);
  }, []);

  const toggleWindowMode = useCallback(() => {
    setWindowMode((prev) => {
      const next: WindowMode = prev === 'deck' ? 'hud' : 'deck';
      void storageRef.current?.saveUiMode(next);
      return next;
    });
  }, []);

  const togglePin = useCallback(() => {
    setSettings((prev) => {
      const nextAlwaysOnTop = !prev.alwaysOnTop;
      const next = { ...prev, alwaysOnTop: nextAlwaysOnTop };
      void storageRef.current?.saveSettings(next);
      pushToast(
        nextAlwaysOnTop
          ? 'Закріплено поверх усіх вікон'
          : 'Режим «Поверх усіх вікон» вимкнено',
        'info'
      );
      return next;
    });
  }, [pushToast]);

  const handleBridgeModeChange = useCallback(
    (mode: BridgeMode) => {
      if (mode === settings.bridgeMode) return;
      updateSettings({ bridgeMode: mode });
      if (mode === 'websocket') {
        pushToast(
          'Режим WebSocket (ws://127.0.0.1:8765)',
          'warning',
          'Локальний сервер Blender MCP не виявлено у пісочниці. Перемкніться на «Mock Міст» для симуляції.'
        );
      } else {
        pushToast(
          'Активовано «Mock Міст»',
          'success',
          'Локальна симуляція MCP готова до роботи.'
        );
      }
    },
    [settings.bridgeMode, updateSettings, pushToast]
  );

  const handleToggleDryRun = useCallback(() => {
    const nextDryRun = !settings.dryRun;
    updateSettings({ dryRun: nextDryRun });
    pushToast(
      nextDryRun ? 'Dry Run увімкнено' : 'Dry Run вимкнено',
      nextDryRun ? 'warning' : 'info',
      nextDryRun
        ? 'Симульовані кроки позначатимуться як перевірка без змін сцени.'
        : 'Наступні кроки оновлюватимуть стан мок-сцени.'
    );
  }, [settings.dryRun, updateSettings, pushToast]);

  const appendEvent = useCallback(
    (event: BridgeEvent, persistHistory: boolean = false) => {
      setEvents((prev) => [event, ...prev]);
      setSelectedEventId(event.id);
      syncSceneFromBridge(activeBridge, persistHistory);
      void storageRef.current?.saveEvent(event);
    },
    [activeBridge, syncSceneFromBridge]
  );

  const handleCopyWithToast = useCallback(
    async (text: string, title: string, description?: string) => {
      const ok = await copyTextSafe(text);
      if (ok) {
        pushToast(title, 'success', description);
      } else {
        pushToast('Не вдалося скопіювати у буфер обміну', 'error');
      }
    },
    [pushToast]
  );

  const handleSimulateOk = useCallback(async () => {
    if (activeExecution) return;
    try {
      const event = await activeBridge.simulateStepOk(settings.dryRun);
      appendEvent(event, !settings.dryRun);
      pushToast(
        settings.dryRun ? 'Dry Run завершено (OK)' : 'Крок bl_kit виконано',
        'success',
        `${event.durationMs} мс · +${event.tokensDelta} tok`
      );
    } catch (error) {
      pushToast(
        'Міст недоступний',
        'error',
        error instanceof Error ? error.message : 'Не вдалося виконати крок.'
      );
    }
  }, [activeBridge, activeExecution, appendEvent, pushToast, settings.dryRun]);

  const handleSimulateError = useCallback(async () => {
    if (activeExecution) return;
    try {
      const event = await activeBridge.simulateStepError(settings.dryRun);
      appendEvent(event, false);
      pushToast(
        'Зафіксовано помилку Blender API',
        'error',
        event.errorSummary ?? 'Перевірте трейсбек в інспекторі.'
      );
    } catch (error) {
      pushToast(
        'Міст недоступний',
        'error',
        error instanceof Error ? error.message : 'Не вдалося симулювати помилку.'
      );
    }
  }, [activeBridge, activeExecution, appendEvent, pushToast, settings.dryRun]);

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
            ? `Dry Run: ${macro.name}`
            : `Макрос виконано: ${macro.name}`,
          settings.dryRun ? 'warning' : 'success',
          settings.dryRun
            ? '0 tok · перевірка без змін сцени'
            : `0 tok витрачено · зекономлено ~${macro.estimatedSavedTokens} tok`
        );
      } catch (error) {
        pushToast(
          'Не вдалося запустити макрос',
          'error',
          error instanceof Error ? error.message : 'Міст відключено.'
        );
      } finally {
        setRunningMacroId(null);
      }
    },
    [activeBridge, activeExecution, appendEvent, pushToast, settings.dryRun]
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
        payload.id ? 'Макрос оновлено' : 'Створено власний макрос',
        'success',
        payload.name
      );
    },
    [pushToast]
  );

  const handleDuplicateMacro = useCallback(
    (macro: DeckMacro) => {
      const cloned: DeckMacro = {
        ...macro,
        id: `macro_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${macro.name} (копія)`,
        isBuiltIn: false,
      };
      setCustomMacros((prev) => {
        const next = [cloned, ...prev];
        void storageRef.current?.saveCustomMacros(next);
        return next;
      });
      pushToast(
        'Макрос продубльовано у власні',
        'info',
        'Тепер його можна редагувати або видаляти.'
      );
    },
    [pushToast]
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
    pushToast('Власний макрос видалено', 'info', removed.name);
  }, [deleteMacroTarget, pushToast]);

  const handleUndo = useCallback(async () => {
    if (activeExecution) return;
    try {
      const event = await activeBridge.triggerUndo(settings.dryRun);
      appendEvent(event, !settings.dryRun);
      pushToast(
        settings.dryRun ? 'Dry Run: перевірка AI Undo' : 'AI Undo виконано',
        settings.dryRun ? 'warning' : 'success',
        event.summary
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Міст відключено.';
      pushToast(
        message.includes('найперша ревізія')
          ? 'Досягнуто початку історії'
          : 'Не вдалося виконати AI Undo',
        message.includes('найперша ревізія') ? 'info' : 'error',
        message
      );
    }
  }, [activeBridge, activeExecution, appendEvent, pushToast, settings.dryRun]);

  const handleCreateManualCheckpoint = useCallback(
    async (title: string) => {
      if (activeExecution) return;
      try {
        const checkpoint = await activeBridge.createManualCheckpoint(title);
        syncSceneFromBridge(activeBridge, true);
        pushToast(
          `Створено чекпойнт #${checkpoint.revision}`,
          'success',
          `${checkpoint.title} · ${checkpoint.objectsSnapshot.length} обʼєкт.`
        );
      } catch (error) {
        pushToast(
          'Не вдалося створити чекпойнт',
          'error',
          error instanceof Error ? error.message : 'Міст відключено.'
        );
      }
    },
    [activeBridge, activeExecution, pushToast, syncSceneFromBridge]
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
          ? `Dry Run: перевірено відкат до #${target.revision}`
          : `Сцену відкочено до ревізії #${target.revision}`,
        settings.dryRun ? 'warning' : 'success',
        `${target.title} · ${target.objectsSnapshot.length} обʼєкт.`
      );
    } catch (error) {
      pushToast(
        'Не вдалося виконати відкат',
        'error',
        error instanceof Error ? error.message : 'Помилка відкату ревізії.'
      );
    }
  }, [
    activeBridge,
    activeExecution,
    appendEvent,
    pushToast,
    rollbackTarget,
    settings.dryRun,
  ]);

  const handleCapturePreview = useCallback(async () => {
    if (activeExecution) return;
    try {
      const event = await activeBridge.capturePreview2x2(settings.dryRun);
      appendEvent(event, false);
      updateSettings({ previewExpanded: true });
      pushToast(
        '2×2 Превʼю захоплено',
        'success',
        `${event.durationMs} мс · 4 ракурси готові`
      );
    } catch (error) {
      pushToast(
        'Не вдалося захопити 2×2 превʼю',
        'error',
        error instanceof Error ? error.message : 'Міст відключено.'
      );
    }
  }, [
    activeBridge,
    activeExecution,
    appendEvent,
    pushToast,
    settings.dryRun,
    updateSettings,
  ]);

  const handleRefreshScene = useCallback(() => {
    syncSceneFromBridge(activeBridge, false);
    const snap = activeBridge.getSceneSnapshot();
    pushToast(
      'Сцену синхронізовано',
      'info',
      `${snap.objects.length} обʼєктів · ревізія #${snap.revision}`
    );
  }, [activeBridge, pushToast, syncSceneFromBridge]);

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
          settings.dryRun
            ? 'Dry Run: Scope перевірено'
            : 'Scope передано у Міст',
          settings.dryRun ? 'warning' : 'success',
          `~${tokenStats.digestTokens} tok (економія −${tokenStats.savingsPercent}%)`
        );
      } catch (error) {
        pushToast(
          'Не вдалося передати Scope',
          'error',
          error instanceof Error ? error.message : 'Міст відключено.'
        );
      }
    },
    [
      activeBridge,
      activeExecution,
      appendEvent,
      pushToast,
      settings.dryRun,
      updateSettings,
    ]
  );

  const handleConfirmClearLogs = useCallback(async () => {
    setClearModalOpen(false);
    setEvents([]);
    setSelectedEventId(null);
    await storageRef.current?.clearEvents();
    pushToast('Журнал потоку очищено', 'info');
  }, [pushToast]);

  const handleCopyErrorForAi = useCallback(
    (event: BridgeEvent) => {
      const payload = [
        `[Blender AI Deck · Контекст помилки]`,
        `Інструмент: ${event.tool}${event.dryRun ? ' (Dry Run)' : ''}`,
        `Версія Blender: ${sceneDigest.blenderVersion}`,
        `Опис: ${event.errorSummary ?? event.summary}`,
        ``,
        `Код:`,
        '```python',
        event.code,
        '```',
        ``,
        `Трейсбек:`,
        '```text',
        event.traceback ?? 'Трейсбек відсутній',
        '```',
      ].join('\n');

      void handleCopyWithToast(
        payload,
        'Помилку скопійовано для AI',
        'Компактний контекст і трейсбек готові до вставки у чат LLM.'
      );
    },
    [handleCopyWithToast, sceneDigest.blenderVersion]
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
    () => [...customMacros, ...BUILT_IN_MACROS],
    [customMacros]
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

  return (
    <div
      className="min-h-screen w-full bg-[#0B0D11] text-[#E6EAF2] flex flex-col items-center justify-center p-4 sm:p-6"
      style={{
        backgroundImage:
          'radial-gradient(circle at 1px 1px, rgba(148, 163, 184, 0.08) 1px, transparent 0)',
        backgroundSize: '24px 24px',
      }}
    >
      <main className="w-full flex flex-col items-center justify-center">
        {windowMode === 'hud' ? (
          <CompactHud
            status={bridgeStatus}
            activeExecution={activeExecution}
            lastEvent={events[0] ?? null}
            totalTokens={hudTokens}
            alwaysOnTop={settings.alwaysOnTop}
            dryRun={settings.dryRun}
            isBusy={isBusy}
            onUndo={() => void handleUndo()}
            onCapturePreview={() => void handleCapturePreview()}
            onTogglePin={togglePin}
            onExpand={() => setAndPersistWindowMode('deck')}
          />
        ) : (
          <section
            aria-label="Розгорнута панель Blender AI Deck"
            className="w-full max-w-[840px] h-[620px] max-h-[calc(100vh-4.5rem)] rounded-xl bg-[#13161D] border border-[#262C3A] shadow-[0_24px_64px_rgba(0,0,0,0.72)] flex flex-col overflow-hidden"
          >
            <DeckHeader
              bridgeMode={settings.bridgeMode}
              dryRun={settings.dryRun}
              alwaysOnTop={settings.alwaysOnTop}
              activeTab={settings.activeTab}
              onBridgeModeChange={handleBridgeModeChange}
              onToggleDryRun={handleToggleDryRun}
              onTogglePin={togglePin}
              onCollapseToHud={() => setAndPersistWindowMode('hud')}
              onTabChange={(tab: DeckTab) => updateSettings({ activeTab: tab })}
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
                onSelectEvent={setSelectedEventId}
                onFilterChange={setFilter}
                onSimulateOk={() => void handleSimulateOk()}
                onSimulateError={() => void handleSimulateError()}
                onRequestClearLogs={() => setClearModalOpen(true)}
                onCapturePreview={() => void handleCapturePreview()}
                onTogglePreviewExpanded={() =>
                  updateSettings({ previewExpanded: !settings.previewExpanded })
                }
                onCopyCode={(evt) =>
                  void handleCopyWithToast(
                    evt.code,
                    'Python-код скопійовано',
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
                    'Scene Digest скопійовано',
                    'Компактний контекст сцени готовий до вставки у промпт LLM.'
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
            ) : (
              <PlaceholderView tab={settings.activeTab} />
            )}
          </section>
        )}

        <div
          aria-label="Гарячі клавіші"
          className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-[#6E788C]"
        >
          <span>
            <kbd className="font-mono text-[#9EA8BC]">Alt+H</kbd> HUD / Панель
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <kbd className="font-mono text-[#9EA8BC]">Alt+P</kbd> Поверх вікон
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <kbd className="font-mono text-[#9EA8BC]">Alt+Z</kbd> AI Undo
          </span>
        </div>
      </main>

      <ConfirmModal
        isOpen={clearModalOpen}
        title="Очистити журнал потоку?"
        description="Усі збережені події MCP-потоку та трейсбеки буде видалено з локального сховища IndexedDB. Цю дію не можна скасувати."
        confirmLabel="Очистити лог"
        onConfirm={() => void handleConfirmClearLogs()}
        onCancel={() => setClearModalOpen(false)}
      />

      <ConfirmModal
        isOpen={rollbackTarget !== null}
        title={
          rollbackTarget
            ? `Відкотити сцену до ревізії #${rollbackTarget.revision}?`
            : ''
        }
        description={
          rollbackTarget
            ? settings.dryRun
              ? `Увімкнено Dry Run: буде перевірено план відкату до «${rollbackTarget.title}» (${rollbackTarget.objectsSnapshot.length} обʼєкт.) без змін поточної сцени.`
              : `Поточна сцена буде відновлена до знімка «${rollbackTarget.title}» (${rollbackTarget.objectsSnapshot.length} обʼєкт.). Усі вкладки («Контекст», «Потік», HUD) синхронізуються автоматично.`
            : ''
        }
        confirmLabel={
          rollbackTarget
            ? `Відкотити до #${rollbackTarget.revision}`
            : 'Відкотити'
        }
        danger={false}
        onConfirm={() => void handleConfirmRollback()}
        onCancel={() => setRollbackTarget(null)}
      />

      <ConfirmModal
        isOpen={deleteMacroTarget !== null}
        title="Видалити власний макрос?"
        description={
          deleteMacroTarget
            ? `Макрос «${deleteMacroTarget.name}» буде остаточно видалено з локального сховища IndexedDB.`
            : ''
        }
        confirmLabel="Видалити"
        onConfirm={handleConfirmDeleteMacro}
        onCancel={() => setDeleteMacroTarget(null)}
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
  );
}
