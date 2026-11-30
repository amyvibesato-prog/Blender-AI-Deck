import type { Locale } from '../i18n/types';
import type {
  ActiveExecution,
  BridgeConnectionStatus,
  BridgeEvent,
  BridgeMode,
  BridgeSettings,
  ContextScopeConfig,
  DeckMacro,
  SceneCheckpoint,
  SceneDigestSummary,
  SceneSnapshot,
  TokenEstimateStats,
  WsConnectionState,
} from '../types';

export type BridgeStatusListener = (
  status: BridgeConnectionStatus,
  activeExecution: ActiveExecution | null
) => void;

export interface BridgeAdapter {
  readonly mode: BridgeMode;
  setLocale(locale: Locale): void;
  connect(urlOverride?: string): Promise<void>;
  disconnect(): Promise<void>;
  ping(): Promise<number>;
  applyBridgeSettings(settings: BridgeSettings): void;
  getStatus(): BridgeConnectionStatus;
  getWsConnectionState(): WsConnectionState;
  getLastError(): string | null;
  getSceneDigest(): SceneDigestSummary;
  getSceneSnapshot(): SceneSnapshot;
  getCheckpoints(): SceneCheckpoint[];
  getActiveCheckpointId(): string | null;
  hydrateCheckpoints(
    checkpoints: SceneCheckpoint[],
    activeCheckpointId: string | null
  ): void;
  toggleObjectViewportSelection(objectId: string): SceneSnapshot;
  createManualCheckpoint(title: string): Promise<SceneCheckpoint>;
  rollbackToCheckpoint(
    checkpointId: string,
    dryRun?: boolean
  ): Promise<{ event: BridgeEvent; checkpoint: SceneCheckpoint }>;
  applyContextScope(
    config: ContextScopeConfig,
    digestText: string,
    tokenStats: TokenEstimateStats,
    dryRun: boolean
  ): Promise<BridgeEvent>;
  simulateStepOk(dryRun: boolean): Promise<BridgeEvent>;
  simulateStepError(dryRun: boolean): Promise<BridgeEvent>;
  runMacro(macro: DeckMacro, dryRun: boolean): Promise<BridgeEvent>;
  triggerUndo(dryRun: boolean): Promise<BridgeEvent>;
  capturePreview2x2(dryRun: boolean): Promise<BridgeEvent>;
  onStatusChange(listener: BridgeStatusListener): () => void;
}
