export type WindowMode = 'hud' | 'deck';

export type DeckTab = 'feed' | 'context' | 'history' | 'macros' | 'bridge';

export type BridgeMode = 'mock' | 'websocket';

export type BridgeConnectionStatus = 'idle' | 'running' | 'error' | 'disconnected';

export type BridgeToolName = 'run_kit' | 'get_digest' | 'preview_2x2' | 'rollback';

export type BridgeEventStatus = 'ok' | 'error';

export type EventFilterType = 'all' | 'ok' | 'error' | 'dry_run';

export interface PreviewSceneSnapshot {
  label: string;
  objectCount: number;
  activeObject: string;
  renderEngine: 'EEVEE_NEXT' | 'CYCLES';
  capturedAt: string;
  variant: 'desk' | 'lighting' | 'bevel' | 'wireframe';
}

export interface BridgeEvent {
  id: string;
  timestamp: string;
  createdAt: number;
  tool: BridgeToolName;
  summary: string;
  status: BridgeEventStatus;
  durationMs: number;
  tokensDelta: number;
  dryRun: boolean;
  code: string;
  traceback?: string;
  errorSummary?: string;
  preview?: PreviewSceneSnapshot;
}

export interface SceneDigestSummary {
  revision: number;
  objectCount: number;
  activeObject: string;
  blenderVersion: string;
  lastUpdated: string;
}

export interface DeckSettings {
  bridgeMode: BridgeMode;
  wsUrl: string;
  dryRun: boolean;
  alwaysOnTop: boolean;
  activeTab: DeckTab;
  previewExpanded: boolean;
  initialized: boolean;
}

export interface ActiveExecution {
  tool: BridgeToolName;
  label: string;
  startedAt: number;
  dryRun: boolean;
}

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}
