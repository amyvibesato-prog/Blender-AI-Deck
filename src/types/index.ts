export type WindowMode = 'hud' | 'deck';

export type DeckTab =
  | 'feed'
  | 'context'
  | 'history'
  | 'macros'
  | 'analytics'
  | 'bridge';

export type BridgeMode = 'mock' | 'websocket';

export type BridgeConnectionStatus = 'idle' | 'running' | 'error' | 'disconnected';

export type BridgeToolName =
  | 'run_kit'
  | 'run_macro'
  | 'get_digest'
  | 'set_scope'
  | 'preview_2x2'
  | 'rollback'
  | 'checkpoint';

export type BridgeEventStatus = 'ok' | 'error';

export type EventFilterType = 'all' | 'ok' | 'error' | 'dry_run';

export type SceneObjectType = 'MESH' | 'LIGHT' | 'CAMERA' | 'EMPTY';

export interface SceneCollection {
  id: string;
  name: string;
  colorTag: 'amber' | 'sky' | 'emerald' | 'violet';
}

export interface SceneObject {
  id: string;
  name: string;
  collectionId: string;
  type: SceneObjectType;
  location: [number, number, number];
  rotation: [number, number, number];
  dimensions: [number, number, number];
  material?: string;
  energy?: number;
  selectedInViewport: boolean;
}

export interface SceneSnapshot {
  collections: SceneCollection[];
  objects: SceneObject[];
  revision: number;
  blenderVersion: string;
  capturedAt: string;
}

export type CheckpointSource = 'auto' | 'manual' | 'rollback';

export interface SceneCheckpoint {
  id: string;
  revision: number;
  timestamp: string;
  title: string;
  source: CheckpointSource;
  objectsSnapshot: SceneObject[];
  deltaSummary: string;
}

export interface CheckpointHistoryState {
  checkpoints: SceneCheckpoint[];
  activeCheckpointId: string | null;
}

export type ContextScopeMode = 'all' | 'collections' | 'selected';

export interface ContextScopeConfig {
  mode: ContextScopeMode;
  enabledCollectionIds: string[];
  excludedObjectIds: string[];
  includeMaterials: boolean;
  includeDimensions: boolean;
  includeRotation: boolean;
}

export interface TokenEstimateStats {
  digestTokens: number;
  rawJsonTokens: number;
  savingsPercent: number;
  digestChars: number;
  digestLines: number;
}

export interface PreviewSceneSnapshot {
  label: string;
  objectCount: number;
  activeObject: string;
  renderEngine: 'EEVEE_NEXT' | 'CYCLES';
  capturedAt: string;
  variant: 'desk' | 'lighting' | 'bevel' | 'wireframe';
  objectsSnapshot?: SceneObject[];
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
  activeDigestTokens?: number;
}

export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HudRect {
  x: number;
  y: number;
  width: number;
}

export interface DeckSettings {
  bridgeMode: BridgeMode;
  wsUrl: string;
  dryRun: boolean;
  alwaysOnTop: boolean;
  activeTab: DeckTab;
  previewExpanded: boolean;
  initialized: boolean;
  activeDigestTokens?: number;
  deckRect?: WindowRect;
  hudRect?: HudRect;
  feedLeftWidth?: number;
  feedPreviewHeight?: number;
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

export type MacroCategory = 'lighting' | 'geometry' | 'scene' | 'render' | 'custom';

export interface DeckMacro {
  id: string;
  name: string;
  description: string;
  category: MacroCategory;
  code: string;
  isBuiltIn: boolean;
  estimatedSavedTokens: number;
}

export interface BlKitSignature {
  name: string;
  signature: string;
  description: string;
  example: string;
}

export type CheckpointStrategy =
  | 'blender_undo_ram'
  | 'collection_blend'
  | 'full_blend';

export type WsConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export interface BridgeSettings {
  wsUrl: string;
  timeoutMs: number;
  autoReconnect: boolean;
  autoCheckpointBeforeAi: boolean;
  checkpointStrategy: CheckpointStrategy;
  maxAutoCheckpoints: number;
  protectManualCheckpoints: boolean;
}

export interface ExportedDeckConfig {
  version: 1;
  exportedAt: string;
  bridgeSettings: BridgeSettings;
  contextScope: ContextScopeConfig;
  customMacros: DeckMacro[];
}
