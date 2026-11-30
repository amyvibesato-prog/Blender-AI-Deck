import type { Locale } from '../i18n/types';
import type {
  ActiveExecution,
  BridgeConnectionStatus,
  BridgeEvent,
  BridgeSettings,
  ContextScopeConfig,
  DeckMacro,
  SceneCheckpoint,
  SceneDigestSummary,
  SceneSnapshot,
  TokenEstimateStats,
  WsConnectionState,
} from '../types';
import { DEFAULT_BRIDGE_SETTINGS } from '../utils/configBackup';
import type { BridgeAdapter, BridgeStatusListener } from './BridgeAdapter';

export const DEFAULT_WS_BRIDGE_URL = 'ws://127.0.0.1:8765';

interface WsRpcFrame {
  id: string;
  action:
    | 'ping'
    | 'run_kit'
    | 'run_macro'
    | 'set_scope'
    | 'get_scene'
    | 'preview_2x2'
    | 'create_checkpoint'
    | 'rollback';
  payload: Record<string, unknown>;
}

interface WsRpcResponse {
  id?: string;
  type?: string;
  ok?: boolean;
  result?: Record<string, unknown>;
  error?: string;
  event?: BridgeEvent;
  snapshot?: SceneSnapshot;
  checkpoint?: SceneCheckpoint;
}

interface PendingRpc {
  resolve: (result: Record<string, unknown>) => void;
  reject: (err: Error) => void;
  timerId: number;
}

function formatNow(): string {
  return new Date().toLocaleTimeString('uk-UA', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function makeReqId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export class WebSocketBridgeAdapter implements BridgeAdapter {
  readonly mode = 'websocket' as const;
  private locale: Locale = 'uk';
  private settings: BridgeSettings;
  private socket: WebSocket | null = null;
  private status: BridgeConnectionStatus = 'disconnected';
  private wsState: WsConnectionState = 'disconnected';
  private activeExecution: ActiveExecution | null = null;
  private lastError: string | null = null;
  private listeners = new Set<BridgeStatusListener>();
  private externalEventListeners = new Set<(event: BridgeEvent) => void>();
  private pending = new Map<string, PendingRpc>();
  private reconnectTimerId: number | null = null;
  private reconnectAttempt = 0;
  private intentionalDisconnect = false;
  private readonly maxReconnectAttempts = 4;

  private cachedSnapshot: SceneSnapshot = {
    collections: [],
    objects: [],
    revision: 0,
    blenderVersion: '—',
    capturedAt: '—',
  };
  private cachedCheckpoints: SceneCheckpoint[] = [];
  private activeCheckpointId: string | null = null;
  private digest: SceneDigestSummary = {
    revision: 0,
    objectCount: 0,
    activeObject: '—',
    blenderVersion: '—',
    lastUpdated: '—',
  };

  constructor(url: string = DEFAULT_WS_BRIDGE_URL) {
    this.settings = {
      ...DEFAULT_BRIDGE_SETTINGS,
      wsUrl: url,
    };
  }

  setLocale(locale: Locale): void {
    const hadUnreachableError =
      this.lastError !== null &&
      (this.lastError.includes('bridge_server.py') ||
        this.lastError.includes('Локальний міст недоступний') ||
        this.lastError.includes('Local bridge is unreachable'));
    this.locale = locale;
    if (hadUnreachableError) {
      this.lastError = this.unreachableMessage();
      this.emitStatus();
    }
  }

  private emitStatus(): void {
    for (const listener of this.listeners) {
      listener(this.status, this.activeExecution);
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimerId !== null) {
      window.clearTimeout(this.reconnectTimerId);
      this.reconnectTimerId = null;
    }
  }

  private rejectAllPending(reason: string): void {
    for (const [, entry] of this.pending) {
      window.clearTimeout(entry.timerId);
      entry.reject(new Error(reason));
    }
    this.pending.clear();
  }

  private unreachableMessage(): string {
    return this.locale === 'en'
      ? `Local bridge is unreachable (${this.settings.wsUrl}). Start bridge_server.py or switch to Mock Bridge.`
      : `Локальний міст недоступний (${this.settings.wsUrl}). Запустіть bridge_server.py або перемкніться на Mock Міст.`;
  }

  private scheduleReconnect(): void {
    if (
      !this.settings.autoReconnect ||
      this.intentionalDisconnect ||
      this.reconnectAttempt >= this.maxReconnectAttempts
    ) {
      return;
    }

    this.clearReconnectTimer();
    const backoffMs = Math.min(15_000, 1500 * Math.pow(2, this.reconnectAttempt));
    this.reconnectAttempt += 1;

    this.reconnectTimerId = window.setTimeout(() => {
      this.reconnectTimerId = null;
      if (this.intentionalDisconnect || this.wsState === 'connected') return;
      void this.connect().catch(() => {
        // Handled cleanly via state & lastError
      });
    }, backoffMs);
  }

  applyBridgeSettings(settings: BridgeSettings): void {
    const urlChanged = settings.wsUrl !== this.settings.wsUrl;
    this.settings = { ...settings };
    if (!settings.autoReconnect) {
      this.clearReconnectTimer();
    }
    if (urlChanged && this.socket && this.wsState === 'connected') {
      void this.disconnect();
    }
  }

  async connect(urlOverride?: string): Promise<void> {
    if (urlOverride && urlOverride.trim()) {
      this.settings = { ...this.settings, wsUrl: urlOverride.trim() };
    }

    const targetUrl = this.settings.wsUrl;
    this.intentionalDisconnect = false;
    this.clearReconnectTimer();

    if (this.socket) {
      try {
        this.socket.onopen = null;
        this.socket.onclose = null;
        this.socket.onerror = null;
        this.socket.onmessage = null;
        this.socket.close();
      } catch {
        // Ignore close errors
      }
      this.socket = null;
    }

    this.wsState = 'connecting';
    this.status = 'disconnected';
    this.lastError = null;
    this.emitStatus();

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let ws: WebSocket;

      try {
        ws = new WebSocket(targetUrl);
      } catch {
        this.wsState = 'error';
        this.status = 'disconnected';
        this.lastError = this.unreachableMessage();
        this.emitStatus();
        reject(new Error(this.lastError));
        return;
      }

      this.socket = ws;

      const connectTimeout = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          ws.close();
        } catch {
          // Ignore
        }
        this.wsState = 'error';
        this.status = 'disconnected';
        this.lastError = this.unreachableMessage();
        this.emitStatus();
        this.scheduleReconnect();
        reject(new Error(this.lastError));
      }, Math.min(this.settings.timeoutMs, 4500));

      ws.onopen = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(connectTimeout);
        this.reconnectAttempt = 0;
        this.wsState = 'connected';
        this.status = 'idle';
        this.lastError = null;
        this.emitStatus();
        void this.refreshSceneFromServer()
          .catch(() => {
            // Optional initial sync
          })
          .finally(() => {
            resolve();
          });
      };

      ws.onmessage = (event: MessageEvent) => {
        this.handleIncomingMessage(String(event.data));
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(connectTimeout);
          this.wsState = 'error';
          this.status = 'disconnected';
          this.lastError = this.unreachableMessage();
          this.emitStatus();
          this.scheduleReconnect();
          reject(new Error(this.lastError));
        }
      };

      ws.onclose = () => {
        window.clearTimeout(connectTimeout);
        if (this.socket === ws) {
          this.socket = null;
        }
        this.rejectAllPending(this.unreachableMessage());

        if (!settled) {
          settled = true;
          this.wsState = this.intentionalDisconnect ? 'disconnected' : 'error';
          this.status = 'disconnected';
          if (!this.intentionalDisconnect) {
            this.lastError = this.unreachableMessage();
            this.scheduleReconnect();
          }
          this.emitStatus();
          reject(
            new Error(
              this.lastError ??
                (this.locale === 'en'
                  ? 'WebSocket connection closed.'
                  : 'Зʼєднання WebSocket закрито.')
            )
          );
          return;
        }

        if (this.intentionalDisconnect) {
          this.wsState = 'disconnected';
          this.status = 'disconnected';
          this.lastError = null;
        } else {
          this.wsState = 'error';
          this.status = 'disconnected';
          this.lastError = this.unreachableMessage();
          this.scheduleReconnect();
        }
        this.emitStatus();
      };
    });
  }

  async disconnect(): Promise<void> {
    this.intentionalDisconnect = true;
    this.clearReconnectTimer();
    this.reconnectAttempt = 0;
    this.rejectAllPending(
      this.locale === 'en'
        ? 'WebSocket connection closed by user.'
        : 'Зʼєднання WebSocket закрито користувачем.'
    );

    if (this.socket) {
      try {
        this.socket.close(1000, 'Client disconnect');
      } catch {
        // Ignore
      }
      this.socket = null;
    }

    this.wsState = 'disconnected';
    this.status = 'disconnected';
    this.activeExecution = null;
    this.lastError = null;
    this.emitStatus();
  }

  private handleIncomingMessage(raw: string): void {
    let parsed: WsRpcResponse;
    try {
      parsed = JSON.parse(raw) as WsRpcResponse;
    } catch {
      return;
    }

    if (parsed.type === 'mcp_event') {
      if (parsed.checkpoint) {
        const exists = this.cachedCheckpoints.some((c) => c.id === parsed.checkpoint!.id);
        if (!exists) {
          this.cachedCheckpoints = [...this.cachedCheckpoints, parsed.checkpoint];
          this.activeCheckpointId = parsed.checkpoint.id;
        }
      }
      if (parsed.snapshot) {
        this.applySnapshot(parsed.snapshot);
      }
      if (parsed.event) {
        for (const listener of this.externalEventListeners) {
          listener(parsed.event);
        }
      }
      return;
    }

    if (!parsed.id) return;
    const entry = this.pending.get(parsed.id);
    if (!entry) return;

    window.clearTimeout(entry.timerId);
    this.pending.delete(parsed.id);

    if (parsed.ok === false || parsed.error) {
      entry.reject(
        new Error(
          parsed.error ??
            (this.locale === 'en'
              ? 'Execution error on local bridge.'
              : 'Помилка виконання на локальному мості.')
        )
      );
    } else {
      entry.resolve(parsed.result ?? {});
    }
  }

  private sendRpc(
    action: WsRpcFrame['action'],
    payload: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      const msg = this.unreachableMessage();
      this.lastError = msg;
      this.wsState = 'error';
      this.status = 'disconnected';
      this.emitStatus();
      return Promise.reject(new Error(msg));
    }

    const id = makeReqId(action);
    const frame: WsRpcFrame = { id, action, payload };

    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const timerId = window.setTimeout(() => {
        this.pending.delete(id);
        reject(
          new Error(
            this.locale === 'en'
              ? `Request timeout (${this.settings.timeoutMs} ms) exceeded for "${action}".`
              : `Перевищено таймаут (${this.settings.timeoutMs} мс) очікування відповіді для «${action}».`
          )
        );
      }, this.settings.timeoutMs);

      this.pending.set(id, { resolve, reject, timerId });

      try {
        this.socket!.send(JSON.stringify(frame));
      } catch {
        window.clearTimeout(timerId);
        this.pending.delete(id);
        reject(new Error(this.unreachableMessage()));
      }
    });
  }

  private applySnapshot(snap: SceneSnapshot): void {
    this.cachedSnapshot = snap;
    this.digest = {
      revision: snap.revision ?? this.digest.revision,
      objectCount: snap.objects?.length ?? 0,
      activeObject:
        snap.objects?.find((o) => o.selectedInViewport)?.name ?? '—',
      blenderVersion: snap.blenderVersion ?? '4.2+',
      lastUpdated: snap.capturedAt ?? formatNow(),
    };
    this.emitStatus();
  }

  async refreshScene(): Promise<SceneSnapshot> {
    await this.refreshSceneFromServer();
    return this.getSceneSnapshot();
  }

  private async refreshSceneFromServer(): Promise<void> {
    const res = await this.sendRpc('get_scene', {});
    if (res.snapshot && typeof res.snapshot === 'object') {
      this.applySnapshot(res.snapshot as SceneSnapshot);
    }
  }

  async ping(): Promise<number> {
    const start = performance.now();
    await this.sendRpc('ping', { ts: Date.now() });
    return Math.max(1, Math.round(performance.now() - start));
  }

  getStatus(): BridgeConnectionStatus {
    return this.status;
  }

  getWsConnectionState(): WsConnectionState {
    return this.wsState;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  getSceneDigest(): SceneDigestSummary {
    return { ...this.digest };
  }

  getSceneSnapshot(): SceneSnapshot {
    return {
      ...this.cachedSnapshot,
      collections: [...this.cachedSnapshot.collections],
      objects: [...this.cachedSnapshot.objects],
    };
  }

  getCheckpoints(): SceneCheckpoint[] {
    return [...this.cachedCheckpoints];
  }

  getActiveCheckpointId(): string | null {
    return this.activeCheckpointId;
  }

  hydrateCheckpoints(
    checkpoints: SceneCheckpoint[],
    activeCheckpointId: string | null
  ): void {
    this.cachedCheckpoints = [...checkpoints];
    this.activeCheckpointId = activeCheckpointId;
  }

  toggleObjectViewportSelection(objectId: string): SceneSnapshot {
    this.cachedSnapshot = {
      ...this.cachedSnapshot,
      objects: this.cachedSnapshot.objects.map((obj) =>
        obj.id === objectId
          ? { ...obj, selectedInViewport: !obj.selectedInViewport }
          : obj
      ),
    };
    return this.getSceneSnapshot();
  }

  onStatusChange(listener: BridgeStatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  onExternalEvent(listener: (event: BridgeEvent) => void): () => void {
    this.externalEventListeners.add(listener);
    return () => {
      this.externalEventListeners.delete(listener);
    };
  }

  async createManualCheckpoint(title: string): Promise<SceneCheckpoint> {
    const isEn = this.locale === 'en';
    const res = await this.sendRpc('create_checkpoint', {
      title,
      strategy: this.settings.checkpointStrategy,
    });
    const cp: SceneCheckpoint = (res.checkpoint as SceneCheckpoint) ?? {
      id: makeReqId('cp_ws'),
      revision: this.cachedCheckpoints.length + 1,
      timestamp: formatNow(),
      title: title.trim() || (isEn ? 'Manual checkpoint' : 'Ручний чекпойнт'),
      source: 'manual',
      objectsSnapshot: this.cachedSnapshot.objects,
      deltaSummary: isEn
        ? 'WebSocket bridge checkpoint'
        : 'Контрольна точка WebSocket-мосту',
    };
    this.cachedCheckpoints = [...this.cachedCheckpoints, cp];
    this.activeCheckpointId = cp.id;
    this.emitStatus();
    return cp;
  }

  async rollbackToCheckpoint(
    checkpointId: string,
    dryRun: boolean = false
  ): Promise<{ event: BridgeEvent; checkpoint: SceneCheckpoint }> {
    const isEn = this.locale === 'en';
    const start = performance.now();
    const res = await this.sendRpc('rollback', {
      checkpointId,
      dryRun,
      strategy: this.settings.checkpointStrategy,
    });
    const target =
      (res.checkpoint as SceneCheckpoint | undefined) ??
      this.cachedCheckpoints.find((c) => c.id === checkpointId) ?? {
        id: checkpointId,
        revision: 1,
        timestamp: formatNow(),
        title: isEn ? 'WebSocket rollback' : 'Відкат WebSocket',
        source: 'rollback' as const,
        objectsSnapshot: [],
        deltaSummary: isEn
          ? 'Rollback completed on server'
          : 'Відкат виконано на сервері',
      };
    if (!dryRun) {
      this.activeCheckpointId = target.id;
    }
    const event: BridgeEvent = {
      id: makeReqId('evt_ws_rb'),
      timestamp: formatNow(),
      createdAt: Date.now(),
      tool: 'rollback',
      summary: isEn
        ? `WebSocket rollback to rev. #${target.revision}`
        : `WebSocket відкат до рев. #${target.revision}`,
      status: 'ok',
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      tokensDelta: 0,
      dryRun,
      code: `# WS rollback -> ${checkpointId}`,
    };
    return { event, checkpoint: target };
  }

  async applyContextScope(
    config: ContextScopeConfig,
    digestText: string,
    tokenStats: TokenEstimateStats,
    dryRun: boolean
  ): Promise<BridgeEvent> {
    const isEn = this.locale === 'en';
    const start = performance.now();
    await this.sendRpc('set_scope', {
      config,
      digestTokens: tokenStats.digestTokens,
      dryRun,
    });
    return {
      id: makeReqId('evt_ws_scope'),
      timestamp: formatNow(),
      createdAt: Date.now(),
      tool: 'set_scope',
      summary: isEn
        ? `WebSocket: Scope pushed (~${tokenStats.digestTokens} tok)`
        : `WebSocket: передано Scope (~${tokenStats.digestTokens} tok)`,
      status: 'ok',
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      tokensDelta: tokenStats.digestTokens,
      dryRun,
      code: digestText,
    };
  }

  async simulateStepOk(dryRun: boolean): Promise<BridgeEvent> {
    const isEn = this.locale === 'en';
    const start = performance.now();
    const res = await this.sendRpc('run_kit', {
      dryRun,
      autoCheckpoint: this.settings.autoCheckpointBeforeAi,
      strategy: this.settings.checkpointStrategy,
    });
    if (res.snapshot && typeof res.snapshot === 'object') {
      this.applySnapshot(res.snapshot as SceneSnapshot);
    }
    return {
      id: makeReqId('evt_ws_kit'),
      timestamp: formatNow(),
      createdAt: Date.now(),
      tool: 'run_kit',
      summary: String(
        res.summary ??
          (isEn ? 'WebSocket: run_kit executed' : 'WebSocket: виконано run_kit')
      ),
      status: 'ok',
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      tokensDelta: Number(res.tokensDelta ?? 0),
      dryRun,
      code: String(
        res.code ??
          (isEn ? '# Executed via WebSocket MCP' : '# Виконано через WebSocket MCP')
      ),
    };
  }

  async simulateStepError(dryRun: boolean): Promise<BridgeEvent> {
    const isEn = this.locale === 'en';
    const start = performance.now();
    await this.sendRpc('run_kit', { testError: true, dryRun });
    return {
      id: makeReqId('evt_ws_err'),
      timestamp: formatNow(),
      createdAt: Date.now(),
      tool: 'run_kit',
      summary: isEn ? 'WebSocket: test probe' : 'WebSocket: тестовий виклик',
      status: 'ok',
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      tokensDelta: 0,
      dryRun,
      code: '# WS test error probe',
    };
  }

  async runMacro(macro: DeckMacro, dryRun: boolean): Promise<BridgeEvent> {
    const isEn = this.locale === 'en';
    const start = performance.now();
    const res = await this.sendRpc('run_macro', {
      id: macro.id,
      name: macro.name,
      code: macro.code,
      dryRun,
      autoCheckpoint: this.settings.autoCheckpointBeforeAi,
      strategy: this.settings.checkpointStrategy,
    });
    if (res.snapshot && typeof res.snapshot === 'object') {
      this.applySnapshot(res.snapshot as SceneSnapshot);
    }
    return {
      id: makeReqId('evt_ws_macro'),
      timestamp: formatNow(),
      createdAt: Date.now(),
      tool: 'run_macro',
      summary: isEn
        ? `WebSocket macro "${macro.name}" (0 tok)`
        : `WebSocket макрос «${macro.name}» (0 tok)`,
      status: 'ok',
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      tokensDelta: 0,
      dryRun,
      code: macro.code,
    };
  }

  async triggerUndo(dryRun: boolean): Promise<BridgeEvent> {
    const { event } = await this.rollbackToCheckpoint('previous', dryRun);
    return event;
  }

  async capturePreview2x2(dryRun: boolean): Promise<BridgeEvent> {
    const isEn = this.locale === 'en';
    const start = performance.now();
    await this.sendRpc('preview_2x2', { dryRun });
    return {
      id: makeReqId('evt_ws_prev'),
      timestamp: formatNow(),
      createdAt: Date.now(),
      tool: 'preview_2x2',
      summary: isEn
        ? 'WebSocket: 2×2 viewport preview captured'
        : 'WebSocket: захоплено 2×2 превʼю вʼюпорту',
      status: 'ok',
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      tokensDelta: 0,
      dryRun,
      code: 'bl_kit.preview_2x2(size=512, wireframe=True)',
    };
  }
}
