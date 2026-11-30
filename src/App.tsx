import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DeckHeader } from './components/deck/DeckHeader';
import { LiveFeedView } from './components/deck/LiveFeedView';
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
import { IndexedDBAdapter } from './storage/IndexedDBAdapter';
import type {
  ActiveExecution,
  BridgeConnectionStatus,
  BridgeEvent,
  BridgeMode,
  DeckSettings,
  DeckTab,
  EventFilterType,
  SceneDigestSummary,
  ToastItem,
  ToastVariant,
  WindowMode,
} from './types';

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
  const [events, setEvents] = useState<BridgeEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [filter, setFilter] = useState<EventFilterType>('all');
  const [bridgeStatus, setBridgeStatus] = useState<BridgeConnectionStatus>('idle');
  const [activeExecution, setActiveExecution] = useState<ActiveExecution | null>(null);
  const [sceneDigest, setSceneDigest] = useState<SceneDigestSummary>(() =>
    mockBridgeRef.current!.getSceneDigest()
  );
  const [clearModalOpen, setClearModalOpen] = useState(false);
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

  // Hydrate persisted state from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    const storage = storageRef.current!;

    async function hydrate() {
      const [savedMode, savedSettings, savedEvents] = await Promise.all([
        storage.getUiMode(),
        storage.getSettings(),
        storage.getEvents(),
      ]);

      if (cancelled) return;

      if (savedMode) {
        setWindowMode(savedMode);
      }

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
      setSceneDigest(activeBridge.getSceneDigest());
    });

    void activeBridge.connect().then(() => {
      setBridgeStatus(activeBridge.getStatus());
      setSceneDigest(activeBridge.getSceneDigest());
    });

    return () => {
      unsubscribe();
    };
  }, [activeBridge, hydrated]);

  const updateSettings = useCallback((patch: Partial<DeckSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void storageRef.current?.saveSettings(next);
      return next;
    });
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
        pushToast('Активовано «Mock Міст»', 'success', 'Локальна симуляція MCP готова до роботи.');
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

  const appendEvent = useCallback((event: BridgeEvent) => {
    setEvents((prev) => [event, ...prev]);
    setSelectedEventId(event.id);
    setSceneDigest(activeBridge.getSceneDigest());
    void storageRef.current?.saveEvent(event);
  }, [activeBridge]);

  const handleSimulateOk = useCallback(async () => {
    if (activeExecution) return;
    try {
      const event = await activeBridge.simulateStepOk(settings.dryRun);
      appendEvent(event);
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
      appendEvent(event);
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

  const handleUndo = useCallback(async () => {
    if (activeExecution) return;
    try {
      const event = await activeBridge.triggerUndo(settings.dryRun);
      appendEvent(event);
      pushToast(
        settings.dryRun ? 'Dry Run: перевірка AI Undo' : 'AI Undo виконано',
        settings.dryRun ? 'warning' : 'success',
        event.summary
      );
    } catch (error) {
      pushToast(
        'Не вдалося виконати AI Undo',
        'error',
        error instanceof Error ? error.message : 'Міст відключено.'
      );
    }
  }, [activeBridge, activeExecution, appendEvent, pushToast, settings.dryRun]);

  const handleCapturePreview = useCallback(async () => {
    if (activeExecution) return;
    try {
      const event = await activeBridge.capturePreview2x2(settings.dryRun);
      appendEvent(event);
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
  }, [activeBridge, activeExecution, appendEvent, pushToast, settings.dryRun, updateSettings]);

  const handleConfirmClearLogs = useCallback(async () => {
    setClearModalOpen(false);
    setEvents([]);
    setSelectedEventId(null);
    await storageRef.current?.clearEvents();
    pushToast('Журнал потоку очищено', 'info');
  }, [pushToast]);

  const handleCopyCode = useCallback(
    async (event: BridgeEvent) => {
      const ok = await copyTextSafe(event.code);
      if (ok) {
        pushToast('Python-код скопійовано', 'success', `${event.tool} · ${event.timestamp}`);
      } else {
        pushToast('Не вдалося скопіювати код', 'error');
      }
    },
    [pushToast]
  );

  const handleCopyErrorForAi = useCallback(
    async (event: BridgeEvent) => {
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

      const ok = await copyTextSafe(payload);
      if (ok) {
        pushToast(
          'Помилку скопійовано для AI',
          'success',
          'Компактний контекст і трейсбек готові до вставки у чат LLM.'
        );
      } else {
        pushToast('Не вдалося скопіювати помилку', 'error');
      }
    },
    [pushToast, sceneDigest.blenderVersion]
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

  const totalTokens = useMemo(
    () => events.reduce((acc, item) => acc + item.tokensDelta, 0),
    [events]
  );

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
      {/* Floating desktop utility window container */}
      <main className="w-full flex flex-col items-center justify-center">
        {windowMode === 'hud' ? (
          <CompactHud
            status={bridgeStatus}
            activeExecution={activeExecution}
            lastEvent={events[0] ?? null}
            totalTokens={totalTokens}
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
                onCopyCode={(evt) => void handleCopyCode(evt)}
                onCopyErrorForAi={(evt) => void handleCopyErrorForAi(evt)}
              />
            ) : (
              <PlaceholderView tab={settings.activeTab} />
            )}
          </section>
        )}

        {/* Quiet keyboard shortcut reference below the floating utility */}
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

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
