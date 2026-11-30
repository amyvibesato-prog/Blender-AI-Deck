import type {
  ActiveExecution,
  BridgeConnectionStatus,
  BridgeEvent,
  BridgeMode,
  SceneDigestSummary,
} from '../types';

export type BridgeStatusListener = (
  status: BridgeConnectionStatus,
  activeExecution: ActiveExecution | null
) => void;

export interface BridgeAdapter {
  readonly mode: BridgeMode;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  getStatus(): BridgeConnectionStatus;
  getSceneDigest(): SceneDigestSummary;
  simulateStepOk(dryRun: boolean): Promise<BridgeEvent>;
  simulateStepError(dryRun: boolean): Promise<BridgeEvent>;
  triggerUndo(dryRun: boolean): Promise<BridgeEvent>;
  capturePreview2x2(dryRun: boolean): Promise<BridgeEvent>;
  onStatusChange(listener: BridgeStatusListener): () => void;
}
