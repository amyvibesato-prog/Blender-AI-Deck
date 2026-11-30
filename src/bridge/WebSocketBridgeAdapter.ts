import type {
  BridgeConnectionStatus,
  BridgeEvent,
  ContextScopeConfig,
  DeckMacro,
  SceneCheckpoint,
  SceneDigestSummary,
  SceneSnapshot,
  TokenEstimateStats,
} from '../types';
import type { BridgeAdapter, BridgeStatusListener } from './BridgeAdapter';

export const DEFAULT_WS_BRIDGE_URL = 'ws://127.0.0.1:8765';

export class WebSocketBridgeAdapter implements BridgeAdapter {
  readonly mode = 'websocket' as const;
  private readonly url: string;
  private socket: WebSocket | null = null;
  private status: BridgeConnectionStatus = 'disconnected';
  private listeners = new Set<BridgeStatusListener>();
  private digest: SceneDigestSummary = {
    revision: 0,
    objectCount: 0,
    activeObject: '—',
    blenderVersion: 'Очікування підключення',
    lastUpdated: '—',
  };

  constructor(url: string = DEFAULT_WS_BRIDGE_URL) {
    this.url = url;
  }

  private emitStatus(): void {
    for (const listener of this.listeners) {
      listener(this.status, null);
    }
  }

  async connect(): Promise<void> {
    this.status = 'disconnected';
    this.emitStatus();

    // Stub for Stage 5 (real local MCP WebSocket bridge at ws://127.0.0.1:8765).
    // Kept non-blocking and offline-safe in AI Studio sandbox.
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }

  async disconnect(): Promise<void> {
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.status = 'disconnected';
    this.emitStatus();
  }

  getStatus(): BridgeConnectionStatus {
    return this.status;
  }

  getSceneDigest(): SceneDigestSummary {
    return { ...this.digest };
  }

  getSceneSnapshot(): SceneSnapshot {
    return {
      collections: [],
      objects: [],
      revision: 0,
      blenderVersion: this.digest.blenderVersion,
      capturedAt: this.digest.lastUpdated,
    };
  }

  getCheckpoints(): SceneCheckpoint[] {
    return [];
  }

  getActiveCheckpointId(): string | null {
    return null;
  }

  hydrateCheckpoints(
    _checkpoints: SceneCheckpoint[],
    _activeCheckpointId: string | null
  ): void {
    // No-op in disconnected WebSocket stub
  }

  toggleObjectViewportSelection(_objectId: string): SceneSnapshot {
    return this.getSceneSnapshot();
  }

  onStatusChange(listener: BridgeStatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private rejectOffline(): Promise<never> {
    return Promise.reject(
      new Error(
        `Локальний WebSocket-міст (${this.url}) не підключено. Перемкніться на «Mock Міст» для роботи в пісочниці.`
      )
    );
  }

  async createManualCheckpoint(_title: string): Promise<SceneCheckpoint> {
    return this.rejectOffline();
  }

  async rollbackToCheckpoint(
    _checkpointId: string,
    _dryRun?: boolean
  ): Promise<{ event: BridgeEvent; checkpoint: SceneCheckpoint }> {
    return this.rejectOffline();
  }

  async applyContextScope(
    _config: ContextScopeConfig,
    _digestText: string,
    _tokenStats: TokenEstimateStats,
    _dryRun: boolean
  ): Promise<BridgeEvent> {
    return this.rejectOffline();
  }

  async simulateStepOk(_dryRun: boolean): Promise<BridgeEvent> {
    return this.rejectOffline();
  }

  async simulateStepError(_dryRun: boolean): Promise<BridgeEvent> {
    return this.rejectOffline();
  }

  async runMacro(_macro: DeckMacro, _dryRun: boolean): Promise<BridgeEvent> {
    return this.rejectOffline();
  }

  async triggerUndo(_dryRun: boolean): Promise<BridgeEvent> {
    return this.rejectOffline();
  }

  async capturePreview2x2(_dryRun: boolean): Promise<BridgeEvent> {
    return this.rejectOffline();
  }
}
