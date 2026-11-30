import type { Locale } from '../i18n/types';
import type {
  ActiveExecution,
  BridgeConnectionStatus,
  BridgeEvent,
  BridgeSettings,
  ContextScopeConfig,
  DeckMacro,
  PreviewSceneSnapshot,
  SceneCheckpoint,
  SceneCollection,
  SceneDigestSummary,
  SceneObject,
  SceneSnapshot,
  TokenEstimateStats,
  WsConnectionState,
} from '../types';
import { DEFAULT_BRIDGE_SETTINGS } from '../utils/configBackup';
import { computeSceneObjectDiff, formatDiffSummary } from '../utils/sceneDiff';
import type { BridgeAdapter, BridgeStatusListener } from './BridgeAdapter';

export class HistoryStartError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HistoryStartError';
  }
}

interface MockStepTemplate {
  key: 'desk' | 'bevel' | 'lighting' | 'monitor';
  checkpointTitle: { uk: string; en: string };
  summary: { uk: string; en: string };
  activeObject: string;
  tokensDelta: number;
  durationMs: number;
  variant: PreviewSceneSnapshot['variant'];
  code: string;
}

interface MockErrorTemplate {
  summary: { uk: string; en: string };
  errorSummary: { uk: string; en: string };
  tokensDelta: number;
  durationMs: number;
  code: string;
  traceback: { uk: string; en: string };
}

const INITIAL_COLLECTIONS: SceneCollection[] = [
  { id: 'col_env', name: 'Env', colorTag: 'emerald' },
  { id: 'col_hero', name: 'Hero', colorTag: 'amber' },
  { id: 'col_props', name: 'Props', colorTag: 'sky' },
  { id: 'col_lights_cam', name: 'Lights_Cam', colorTag: 'violet' },
];

function createInitialSceneObjects(): SceneObject[] {
  return [
    {
      id: 'obj_floor',
      name: 'Studio_Floor_Cyclorama',
      collectionId: 'col_env',
      type: 'MESH',
      location: [0.0, 0.0, 0.0],
      rotation: [0.0, 0.0, 0.0],
      dimensions: [8.0, 8.0, 3.2],
      material: 'Cyclorama_Matte_Gray',
      selectedInViewport: false,
    },
    {
      id: 'obj_backdrop',
      name: 'Studio_Acoustic_Panels',
      collectionId: 'col_env',
      type: 'MESH',
      location: [0.0, 2.2, 1.4],
      rotation: [0.0, 0.0, 0.0],
      dimensions: [3.6, 0.08, 2.4],
      material: 'Felt_Charcoal',
      selectedInViewport: false,
    },
    {
      id: 'obj_desk_main',
      name: 'Studio_Desk_Main',
      collectionId: 'col_hero',
      type: 'MESH',
      location: [0.0, 0.0, 0.75],
      rotation: [0.0, 0.0, 0.0],
      dimensions: [1.6, 0.8, 0.75],
      material: 'Oak_Matte',
      selectedInViewport: true,
    },
    {
      id: 'obj_desk_legs',
      name: 'Desk_Legs_Frame',
      collectionId: 'col_hero',
      type: 'MESH',
      location: [0.0, 0.0, 0.36],
      rotation: [0.0, 0.0, 0.0],
      dimensions: [1.44, 0.64, 0.72],
      material: 'Steel_Powder_Black',
      selectedInViewport: false,
    },
    {
      id: 'obj_lamp',
      name: 'Desk_Lamp_Arch',
      collectionId: 'col_props',
      type: 'MESH',
      location: [-0.58, 0.22, 0.77],
      rotation: [0.0, 0.0, 28.0],
      dimensions: [0.18, 0.32, 0.46],
      material: 'Brushed_Aluminum',
      selectedInViewport: true,
    },
    {
      id: 'obj_keyboard',
      name: 'Keyboard_Mech_75',
      collectionId: 'col_props',
      type: 'MESH',
      location: [0.0, -0.18, 0.77],
      rotation: [4.0, 0.0, 0.0],
      dimensions: [0.33, 0.14, 0.03],
      material: 'PBT_Dark_Slate',
      selectedInViewport: false,
    },
    {
      id: 'obj_key_light',
      name: 'Key_Area_Light',
      collectionId: 'col_lights_cam',
      type: 'LIGHT',
      location: [2.1, -1.8, 2.9],
      rotation: [54.0, 0.0, 42.0],
      dimensions: [1.2, 1.2, 0.0],
      energy: 320,
      selectedInViewport: true,
    },
    {
      id: 'obj_main_cam',
      name: 'Main_Camera',
      collectionId: 'col_lights_cam',
      type: 'CAMERA',
      location: [0.0, -2.85, 1.55],
      rotation: [72.0, 0.0, 0.0],
      dimensions: [0.0, 0.0, 0.0],
      selectedInViewport: false,
    },
  ];
}

const OK_STEP_TEMPLATES: MockStepTemplate[] = [
  {
    key: 'desk',
    checkpointTitle: {
      uk: 'Додано тумбу Side_Drawer_Unit',
      en: 'Added Side_Drawer_Unit cabinet',
    },
    summary: {
      uk: 'Створення тумби біля робочого столу (0.45×0.6×0.72 м) із дубовим фасадом',
      en: 'Create side drawer cabinet next to desk (0.45×0.6×0.72 m) with matte oak finish',
    },
    activeObject: 'Side_Drawer_Unit',
    tokensDelta: 48,
    durationMs: 142,
    variant: 'desk',
    code: `import bpy
from blender_mcp import bl_kit

drawer = bl_kit.primitives.create_box(
    name="Side_Drawer_Unit",
    size=(0.45, 0.60, 0.72),
    location=(1.08, -0.05, 0.36)
)
bl_kit.materials.assign_pbr(
    drawer,
    preset="oak_matte",
    roughness=0.42
)
bpy.context.view_layer.update()`,
  },
  {
    key: 'bevel',
    checkpointTitle: {
      uk: 'Фаски Bevel для Studio_Desk_Main',
      en: 'Bevel edges for Studio_Desk_Main',
    },
    summary: {
      uk: 'Додавання фасок Bevel (3 сегменти) та зважених нормалей для столу',
      en: 'Add Bevel modifier (3 segments) and Weighted Normal smoothing to Studio_Desk_Main',
    },
    activeObject: 'Studio_Desk_Main',
    tokensDelta: 36,
    durationMs: 118,
    variant: 'bevel',
    code: `import bpy
from blender_mcp import bl_kit

obj = bpy.data.objects["Studio_Desk_Main"]
bevel = bl_kit.modifiers.ensure(obj, "DeskBevel", "BEVEL")
bevel.width = 0.008
bevel.segments = 3
bevel.limit_method = "ANGLE"
bevel.angle_limit = 0.523599

normals = bl_kit.modifiers.ensure(obj, "WeightedNormal", "WEIGHTED_NORMAL")
normals.keep_sharp = True
bl_kit.mesh.shade_auto_smooth(obj, angle_deg=35.0)`,
  },
  {
    key: 'lighting',
    checkpointTitle: {
      uk: '3-точкове студійне освітлення',
      en: '3-point studio lighting rig',
    },
    summary: {
      uk: 'Налаштування 3-точкового студійного освітлення (Key / Fill / Rim)',
      en: 'Configure 3-point studio lighting rig (Key / Fill / Rim)',
    },
    activeObject: 'Rim_Area_Light',
    tokensDelta: 62,
    durationMs: 164,
    variant: 'lighting',
    code: `import bpy
from blender_mcp import bl_kit

rig = bl_kit.lighting.setup_three_point(
    target=(0.0, 0.0, 0.75),
    key_energy=350.0,
    fill_energy=95.0,
    rim_energy=180.0,
    key_temp_k=5400,
    rim_temp_k=6800
)
bpy.context.scene.render.engine = "BLENDER_EEVEE_NEXT"
bpy.context.scene.view_settings.look = "AgX - Medium High Contrast"`,
  },
  {
    key: 'monitor',
    checkpointTitle: {
      uk: 'Додано Monitor_34_Curved та стійку',
      en: 'Added Monitor_34_Curved and stand',
    },
    summary: {
      uk: 'Додавання широкоформатного монітора 34″ та алюмінієвої стійки',
      en: 'Add 34″ ultrawide curved monitor and anodized aluminum stand',
    },
    activeObject: 'Monitor_34_Curved',
    tokensDelta: 54,
    durationMs: 151,
    variant: 'wireframe',
    code: `import bpy
from blender_mcp import bl_kit

display = bl_kit.assets.build_monitor(
    name="Monitor_34_Curved",
    diagonal_inch=34,
    location=(0.0, 0.24, 1.06),
    tilt_deg=-4.5
)
bl_kit.materials.assign_pbr(
    display,
    preset="anodized_aluminum",
    metallic=0.88,
    roughness=0.26
)`,
  },
];

const ERROR_TEMPLATES: MockErrorTemplate[] = [
  {
    summary: {
      uk: 'Помилка призначення шейдера: застарілий сокет Principled BSDF у Blender 4.x',
      en: 'Shader assignment failed: deprecated Principled BSDF socket in Blender 4.x',
    },
    errorSummary: {
      uk: "KeyError: \"key 'Specular' not found\" у вузлі Principled BSDF (Blender 4.2)",
      en: "KeyError: \"key 'Specular' not found\" in Principled BSDF node (Blender 4.2)",
    },
    tokensDelta: 29,
    durationMs: 84,
    code: `import bpy

mat = bpy.data.materials.new(name="Anodized_Frame")
mat.use_nodes = True
bsdf = mat.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Base Color"].default_value = (0.14, 0.16, 0.20, 1.0)
bsdf.inputs["Specular"].default_value = 0.65
bsdf.inputs["Roughness"].default_value = 0.24`,
    traceback: {
      uk: `Traceback (most recent call last):
  File "<mcp_runner>/bl_kit/executor.py", line 114, in exec_snippet
    exec(compiled, namespace)
  File "<llm_step_04>", line 7, in <module>
    bsdf.inputs["Specular"].default_value = 0.65
KeyError: "bpy_prop_collection[key]: key 'Specular' not found"

Підказка API Blender 4.x: сокет 'Specular' перейменовано на 'Specular IOR Level'.`,
      en: `Traceback (most recent call last):
  File "<mcp_runner>/bl_kit/executor.py", line 114, in exec_snippet
    exec(compiled, namespace)
  File "<llm_step_04>", line 7, in <module>
    bsdf.inputs["Specular"].default_value = 0.65
KeyError: "bpy_prop_collection[key]: key 'Specular' not found"

Blender 4.x API Hint: socket 'Specular' was renamed to 'Specular IOR Level'.`,
    },
  },
  {
    summary: {
      uk: 'Помилка згладжування сітки: видалений атрибут use_auto_smooth у Blender 4.1+',
      en: 'Mesh smoothing failed: use_auto_smooth removed in Blender 4.1+',
    },
    errorSummary: {
      uk: "AttributeError: 'Mesh' object has no attribute 'use_auto_smooth'",
      en: "AttributeError: 'Mesh' object has no attribute 'use_auto_smooth'",
    },
    tokensDelta: 24,
    durationMs: 71,
    code: `import bpy

obj = bpy.data.objects["Studio_Desk_Main"]
mesh = obj.data
mesh.use_auto_smooth = True
mesh.auto_smooth_angle = 0.610865`,
    traceback: {
      uk: `Traceback (most recent call last):
  File "<mcp_runner>/bl_kit/executor.py", line 114, in exec_snippet
    exec(compiled, namespace)
  File "<llm_step_07>", line 5, in <module>
    mesh.use_auto_smooth = True
AttributeError: 'Mesh' object has no attribute 'use_auto_smooth'

Підказка API Blender 4.1+: використовуйте модифікатор 'Smooth by Angle' або bl_kit.mesh.shade_auto_smooth().`,
      en: `Traceback (most recent call last):
  File "<mcp_runner>/bl_kit/executor.py", line 114, in exec_snippet
    exec(compiled, namespace)
  File "<llm_step_07>", line 5, in <module>
    mesh.use_auto_smooth = True
AttributeError: 'Mesh' object has no attribute 'use_auto_smooth'

Blender 4.1+ API Hint: use the 'Smooth by Angle' modifier or bl_kit.mesh.shade_auto_smooth().`,
    },
  },
];

function formatTime(date: Date, locale: Locale = 'uk'): string {
  return date.toLocaleTimeString(locale === 'en' ? 'en-US' : 'uk-UA', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function cloneObjects(objects: SceneObject[]): SceneObject[] {
  return objects.map((obj) => ({
    ...obj,
    location: [...obj.location] as [number, number, number],
    rotation: [...obj.rotation] as [number, number, number],
    dimensions: [...obj.dimensions] as [number, number, number],
  }));
}

function cloneCheckpoints(checkpoints: SceneCheckpoint[]): SceneCheckpoint[] {
  return checkpoints.map((cp) => ({
    ...cp,
    objectsSnapshot: cloneObjects(cp.objectsSnapshot),
  }));
}

export function createInitialSeedCheckpoints(
  locale: Locale = 'uk'
): SceneCheckpoint[] {
  const isEn = locale === 'en';
  const allObjects = createInitialSceneObjects();
  const byId = (ids: string[]) =>
    cloneObjects(allObjects.filter((obj) => ids.includes(obj.id)));

  const now = Date.now();
  const t1 = new Date(now - 240_000);
  const t2 = new Date(now - 165_000);
  const t3 = new Date(now - 95_000);
  const t4 = new Date(now - 28_000);
  const addedPrefix = isEn ? '+ Added:' : '+ Додано:';

  return [
    {
      id: 'cp_seed_01',
      revision: 1,
      timestamp: formatTime(t1, locale),
      title: isEn ? 'Base Studio' : 'Базова студія',
      source: 'auto',
      objectsSnapshot: byId(['obj_floor', 'obj_backdrop', 'obj_main_cam']),
      deltaSummary: `${addedPrefix} Studio_Floor_Cyclorama, Studio_Acoustic_Panels, Main_Camera`,
    },
    {
      id: 'cp_seed_02',
      revision: 2,
      timestamp: formatTime(t2, locale),
      title: isEn ? 'Added Studio_Desk_Main' : 'Додано Studio_Desk_Main',
      source: 'auto',
      objectsSnapshot: byId([
        'obj_floor',
        'obj_backdrop',
        'obj_main_cam',
        'obj_desk_main',
        'obj_desk_legs',
      ]),
      deltaSummary: `${addedPrefix} Studio_Desk_Main, Desk_Legs_Frame`,
    },
    {
      id: 'cp_seed_03',
      revision: 3,
      timestamp: formatTime(t3, locale),
      title: isEn ? 'Key Light & Desk Lamp' : 'Ключове світло та лампа',
      source: 'auto',
      objectsSnapshot: byId([
        'obj_floor',
        'obj_backdrop',
        'obj_main_cam',
        'obj_desk_main',
        'obj_desk_legs',
        'obj_lamp',
        'obj_key_light',
      ]),
      deltaSummary: `${addedPrefix} Desk_Lamp_Arch, Key_Area_Light`,
    },
    {
      id: 'cp_seed_04',
      revision: 4,
      timestamp: formatTime(t4, locale),
      title: isEn ? 'Workspace Detailing' : 'Деталізація робочої зони',
      source: 'auto',
      objectsSnapshot: cloneObjects(allObjects),
      deltaSummary: `${addedPrefix} Keyboard_Mech_75`,
    },
  ];
}

export function createInitialSeedEvents(locale: Locale = 'uk'): BridgeEvent[] {
  const isEn = locale === 'en';
  const now = Date.now();
  const t1 = new Date(now - 95_000);
  const t2 = new Date(now - 64_000);
  const t3 = new Date(now - 38_000);
  const t4 = new Date(now - 12_000);
  const fullScene = createInitialSceneObjects();

  return [
    {
      id: 'seed_run_kit_01',
      timestamp: formatTime(t4, locale),
      createdAt: t4.getTime(),
      tool: 'run_kit',
      summary: isEn
        ? 'Create studio desk (1.6×0.8×0.75 m) with matte oak material'
        : 'Створення робочого столу (1.6×0.8×0.75 м) із дубовим матеріалом',
      status: 'ok',
      durationMs: 142,
      tokensDelta: 48,
      dryRun: false,
      code: `import bpy
from blender_mcp import bl_kit

desk = bl_kit.primitives.create_box(
    name="Studio_Desk_Main",
    size=(1.60, 0.80, 0.045),
    location=(0.0, 0.0, 0.75)
)
bl_kit.furniture.attach_legs(
    target=desk,
    height=0.725,
    profile="tapered_steel",
    inset=0.08
)
bl_kit.materials.assign_pbr(desk, preset="oak_matte", roughness=0.42)`,
      preview: {
        label: isEn ? 'Studio Desk · 4 views' : 'Студійний стіл · 4 ракурси',
        objectCount: fullScene.length,
        activeObject: 'Studio_Desk_Main',
        renderEngine: 'EEVEE_NEXT',
        capturedAt: formatTime(t4, locale),
        variant: 'desk',
        objectsSnapshot: cloneObjects(fullScene),
      },
    },
    {
      id: 'seed_preview_02',
      timestamp: formatTime(t3, locale),
      createdAt: t3.getTime(),
      tool: 'preview_2x2',
      summary: isEn
        ? 'Captured 2×2 orthographic viewport preview (1024×1024)'
        : 'Захоплення 2×2 ортографічного превʼю сцени (1024×1024)',
      status: 'ok',
      durationMs: 186,
      tokensDelta: 112,
      dryRun: false,
      code: `import bpy
from blender_mcp import bl_kit

sheet = bl_kit.viewport.capture_quad_2x2(
    views=("PERSP", "TOP", "FRONT", "RIGHT"),
    resolution=(512, 512),
    overlay_wireframe=True,
    shading="SOLID"
)
print(f"Captured quad preview: {sheet.byte_size} bytes")`,
      preview: {
        label: isEn
          ? '2×2 Contact Sheet · Persp / Top / Front / Right'
          : 'Контакт-лист 2×2 · Перспектива / Зверху / Спереду / Справа',
        objectCount: fullScene.length,
        activeObject: 'Studio_Desk_Main',
        renderEngine: 'EEVEE_NEXT',
        capturedAt: formatTime(t3, locale),
        variant: 'wireframe',
        objectsSnapshot: cloneObjects(fullScene),
      },
    },
    {
      id: 'seed_digest_03',
      timestamp: formatTime(t2, locale),
      createdAt: t2.getTime(),
      tool: 'get_digest',
      summary: isEn
        ? 'Fetched compact scene digest (8 objects, EEVEE Next)'
        : 'Отримано компактний дайджест сцени (8 обʼєктів, EEVEE Next)',
      status: 'ok',
      durationMs: 78,
      tokensDelta: 14,
      dryRun: false,
      code: `from blender_mcp import bl_kit

digest = bl_kit.scene.get_digest(
    include_bounds=True,
    include_materials=True,
    max_depth=3
)
# Returned 8 objects across 4 collections: Env, Hero, Props, Lights_Cam`,
    },
    {
      id: 'seed_bevel_04',
      timestamp: formatTime(t1, locale),
      createdAt: t1.getTime(),
      tool: 'run_kit',
      summary: OK_STEP_TEMPLATES[1].summary[locale],
      status: 'ok',
      durationMs: 118,
      tokensDelta: 36,
      dryRun: false,
      code: OK_STEP_TEMPLATES[1].code,
    },
  ];
}

export class MockBridgeAdapter implements BridgeAdapter {
  readonly mode = 'mock' as const;
  private locale: Locale = 'uk';
  private status: BridgeConnectionStatus = 'idle';
  private activeExecution: ActiveExecution | null = null;
  private listeners = new Set<BridgeStatusListener>();
  private okCursor = 1;
  private errCursor = 0;
  private collections: SceneCollection[] = INITIAL_COLLECTIONS.map((c) => ({ ...c }));
  private checkpoints: SceneCheckpoint[] = createInitialSeedCheckpoints('uk');
  private activeCheckpointId: string | null = 'cp_seed_04';
  private objects: SceneObject[] = createInitialSceneObjects();
  private renderEngine: 'EEVEE_NEXT' | 'CYCLES' = 'EEVEE_NEXT';
  private bridgeSettings: BridgeSettings = { ...DEFAULT_BRIDGE_SETTINGS };
  private digest: SceneDigestSummary = {
    revision: 4,
    objectCount: 8,
    activeObject: 'Studio_Desk_Main',
    blenderVersion: '4.2.3 LTS',
    lastUpdated: formatTime(new Date(), 'uk'),
  };

  setLocale(locale: Locale): void {
    this.locale = locale;
  }

  private emitStatus(): void {
    for (const listener of this.listeners) {
      listener(this.status, this.activeExecution);
    }
  }

  private getNextRevision(): number {
    const maxRev = this.checkpoints.reduce(
      (max, cp) => Math.max(max, cp.revision),
      0
    );
    return maxRev + 1;
  }

  private enforceCheckpointRingBuffer(): void {
    const limit = Math.max(1, this.bridgeSettings.maxAutoCheckpoints);
    const sorted = [...this.checkpoints].sort((a, b) => a.revision - b.revision);

    if (this.bridgeSettings.protectManualCheckpoints) {
      const autoCheckpoints = sorted.filter((cp) => cp.source === 'auto');
      let excess = autoCheckpoints.length - limit;
      if (excess <= 0) return;

      const toDropIds = new Set<string>();
      for (const cp of autoCheckpoints) {
        if (excess <= 0) break;
        if (cp.id === this.activeCheckpointId) continue;
        toDropIds.add(cp.id);
        excess -= 1;
      }

      if (toDropIds.size > 0) {
        this.checkpoints = sorted.filter((cp) => !toDropIds.has(cp.id));
      }
      return;
    }

    let excess = sorted.length - limit;
    if (excess <= 0) return;

    const toDropIds = new Set<string>();
    for (const cp of sorted) {
      if (excess <= 0) break;
      if (cp.id === this.activeCheckpointId) continue;
      toDropIds.add(cp.id);
      excess -= 1;
    }

    if (toDropIds.size > 0) {
      this.checkpoints = sorted.filter((cp) => !toDropIds.has(cp.id));
    }
  }

  async connect(_urlOverride?: string): Promise<void> {
    this.status = 'idle';
    this.activeExecution = null;
    this.emitStatus();
  }

  async disconnect(): Promise<void> {
    this.status = 'disconnected';
    this.activeExecution = null;
    this.emitStatus();
  }

  async ping(): Promise<number> {
    const start = performance.now();
    await delay(14 + Math.floor(Math.random() * 14));
    return Math.max(1, Math.round(performance.now() - start));
  }

  applyBridgeSettings(settings: BridgeSettings): void {
    this.bridgeSettings = { ...settings };
    this.enforceCheckpointRingBuffer();
    this.emitStatus();
  }

  resetToDefaults(locale: Locale = this.locale): void {
    this.locale = locale;
    this.okCursor = 1;
    this.errCursor = 0;
    this.renderEngine = 'EEVEE_NEXT';
    this.bridgeSettings = { ...DEFAULT_BRIDGE_SETTINGS };
    this.checkpoints = createInitialSeedCheckpoints(locale);
    this.activeCheckpointId = 'cp_seed_04';
    this.objects = createInitialSceneObjects();
    this.digest = {
      revision: 4,
      objectCount: this.objects.length,
      activeObject: 'Studio_Desk_Main',
      blenderVersion: '4.2.3 LTS',
      lastUpdated: formatTime(new Date(), locale),
    };
    this.status = 'idle';
    this.activeExecution = null;
    this.emitStatus();
  }

  getStatus(): BridgeConnectionStatus {
    return this.status;
  }

  getWsConnectionState(): WsConnectionState {
    return this.status === 'disconnected' ? 'disconnected' : 'connected';
  }

  getLastError(): string | null {
    return null;
  }

  getSceneDigest(): SceneDigestSummary {
    return {
      ...this.digest,
      objectCount: this.objects.length,
    };
  }

  getSceneSnapshot(): SceneSnapshot {
    return {
      collections: this.collections.map((c) => ({ ...c })),
      objects: cloneObjects(this.objects),
      revision: this.digest.revision,
      blenderVersion: this.digest.blenderVersion,
      capturedAt: this.digest.lastUpdated,
    };
  }

  getCheckpoints(): SceneCheckpoint[] {
    return cloneCheckpoints(this.checkpoints);
  }

  getActiveCheckpointId(): string | null {
    return this.activeCheckpointId;
  }

  hydrateCheckpoints(
    checkpoints: SceneCheckpoint[],
    activeCheckpointId: string | null
  ): void {
    if (checkpoints.length === 0) return;

    const sorted = cloneCheckpoints(checkpoints).sort(
      (a, b) => a.revision - b.revision
    );
    this.checkpoints = sorted;

    const resolvedActive =
      sorted.find((cp) => cp.id === activeCheckpointId) ??
      sorted[sorted.length - 1];

    this.activeCheckpointId = resolvedActive.id;
    this.objects = cloneObjects(resolvedActive.objectsSnapshot);
    const activeObj =
      this.objects.find((o) => o.selectedInViewport)?.name ??
      this.objects[this.objects.length - 1]?.name ??
      '—';

    this.digest = {
      ...this.digest,
      revision: resolvedActive.revision,
      objectCount: this.objects.length,
      activeObject: activeObj,
      lastUpdated: resolvedActive.timestamp,
    };
  }

  toggleObjectViewportSelection(objectId: string): SceneSnapshot {
    this.objects = this.objects.map((obj) =>
      obj.id === objectId
        ? { ...obj, selectedInViewport: !obj.selectedInViewport }
        : obj
    );
    return this.getSceneSnapshot();
  }

  onStatusChange(listener: BridgeStatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private applyMockSceneMutation(template: MockStepTemplate): void {
    if (template.key === 'desk') {
      const existing = this.objects.find((o) => o.id === 'obj_side_drawer');
      if (!existing) {
        this.objects.push({
          id: 'obj_side_drawer',
          name: 'Side_Drawer_Unit',
          collectionId: 'col_hero',
          type: 'MESH',
          location: [1.08, -0.05, 0.36],
          rotation: [0.0, 0.0, 0.0],
          dimensions: [0.45, 0.6, 0.72],
          material: 'Oak_Matte',
          selectedInViewport: true,
        });
      } else {
        const suffix = this.getNextRevision();
        this.objects.push({
          id: `obj_shelf_${suffix}`,
          name: `Studio_Shelf_${suffix}`,
          collectionId: 'col_hero',
          type: 'MESH',
          location: [-1.15, 0.1, 0.9],
          rotation: [0.0, 0.0, 0.0],
          dimensions: [0.6, 0.28, 0.04],
          material: 'Oak_Matte',
          selectedInViewport: true,
        });
      }
    } else if (template.key === 'bevel') {
      const hasDesk = this.objects.some((o) => o.id === 'obj_desk_main');
      if (hasDesk) {
        this.objects = this.objects.map((obj) =>
          obj.id === 'obj_desk_main'
            ? {
                ...obj,
                material:
                  obj.material === 'Oak_Matte_Beveled'
                    ? 'Oak_Satin_Beveled'
                    : 'Oak_Matte_Beveled',
                selectedInViewport: true,
              }
            : obj
        );
      } else {
        this.objects.push({
          id: 'obj_desk_main',
          name: 'Studio_Desk_Main',
          collectionId: 'col_hero',
          type: 'MESH',
          location: [0.0, 0.0, 0.75],
          rotation: [0.0, 0.0, 0.0],
          dimensions: [1.6, 0.8, 0.75],
          material: 'Oak_Matte_Beveled',
          selectedInViewport: true,
        });
      }
    } else if (template.key === 'lighting') {
      if (this.objects.some((o) => o.id === 'obj_key_light')) {
        this.objects = this.objects.map((obj) =>
          obj.id === 'obj_key_light' ? { ...obj, energy: 350 } : obj
        );
      } else {
        this.objects.push({
          id: 'obj_key_light',
          name: 'Key_Area_Light',
          collectionId: 'col_lights_cam',
          type: 'LIGHT',
          location: [2.1, -1.8, 2.9],
          rotation: [54.0, 0.0, 42.0],
          dimensions: [1.2, 1.2, 0.0],
          energy: 350,
          selectedInViewport: true,
        });
      }
      if (!this.objects.some((o) => o.id === 'obj_fill_light')) {
        this.objects.push({
          id: 'obj_fill_light',
          name: 'Fill_Area_Light',
          collectionId: 'col_lights_cam',
          type: 'LIGHT',
          location: [-2.2, -1.4, 2.2],
          rotation: [62.0, 0.0, -48.0],
          dimensions: [1.4, 1.4, 0.0],
          energy: 95,
          selectedInViewport: false,
        });
      }
      if (!this.objects.some((o) => o.id === 'obj_rim_light')) {
        this.objects.push({
          id: 'obj_rim_light',
          name: 'Rim_Area_Light',
          collectionId: 'col_lights_cam',
          type: 'LIGHT',
          location: [0.2, 2.1, 2.45],
          rotation: [122.0, 0.0, 175.0],
          dimensions: [1.6, 0.5, 0.0],
          energy: 180,
          selectedInViewport: true,
        });
      }
    } else if (template.key === 'monitor') {
      if (!this.objects.some((o) => o.id === 'obj_monitor_34')) {
        this.objects.push({
          id: 'obj_monitor_34',
          name: 'Monitor_34_Curved',
          collectionId: 'col_props',
          type: 'MESH',
          location: [0.0, 0.24, 1.06],
          rotation: [-4.5, 0.0, 0.0],
          dimensions: [0.81, 0.12, 0.37],
          material: 'Anodized_Aluminum',
          selectedInViewport: true,
        });
      }
      if (!this.objects.some((o) => o.id === 'obj_monitor_stand')) {
        this.objects.push({
          id: 'obj_monitor_stand',
          name: 'Monitor_Stand_Alu',
          collectionId: 'col_props',
          type: 'MESH',
          location: [0.0, 0.28, 0.88],
          rotation: [0.0, 0.0, 0.0],
          dimensions: [0.26, 0.22, 0.28],
          material: 'Anodized_Aluminum',
          selectedInViewport: false,
        });
      }
    }
  }

  async createManualCheckpoint(title: string): Promise<SceneCheckpoint> {
    const isEn = this.locale === 'en';
    const now = new Date();
    const nextRev = this.getNextRevision();
    const cleanedTitle =
      title.trim() ||
      (isEn ? `Manual checkpoint #${nextRev}` : `Ручний чекпойнт #${nextRev}`);

    const checkpoint: SceneCheckpoint = {
      id: generateId('cp_man'),
      revision: nextRev,
      timestamp: formatTime(now, this.locale),
      title: cleanedTitle,
      source: 'manual',
      objectsSnapshot: cloneObjects(this.objects),
      deltaSummary: isEn
        ? 'Manual checkpoint (current scene snapshot)'
        : 'Ручна контрольна точка (знімок поточного стану)',
    };

    this.checkpoints = [...this.checkpoints, checkpoint];
    this.activeCheckpointId = checkpoint.id;
    this.digest = {
      ...this.digest,
      revision: checkpoint.revision,
      lastUpdated: checkpoint.timestamp,
    };
    this.emitStatus();
    return {
      ...checkpoint,
      objectsSnapshot: cloneObjects(checkpoint.objectsSnapshot),
    };
  }

  async rollbackToCheckpoint(
    checkpointId: string,
    dryRun: boolean = false
  ): Promise<{ event: BridgeEvent; checkpoint: SceneCheckpoint }> {
    const isEn = this.locale === 'en';
    const target = this.checkpoints.find((cp) => cp.id === checkpointId);
    if (!target) {
      throw new Error(
        isEn
          ? 'Selected checkpoint was not found in history.'
          : 'Обраний чекпойнт не знайдено в історії.'
      );
    }

    this.status = 'running';
    this.activeExecution = {
      tool: 'rollback',
      label: dryRun
        ? isEn
          ? `Dry Run: verifying rollback to rev. #${target.revision}`
          : `Dry Run: перевірка відкату до рев. #${target.revision}`
        : isEn
          ? `Rolling back scene to rev. #${target.revision} (${target.title})...`
          : `Відкат сцени до ревізії #${target.revision} (${target.title})...`,
      startedAt: Date.now(),
      dryRun,
    };
    this.emitStatus();

    await delay(380);

    const now = new Date();
    const diff = computeSceneObjectDiff(this.objects, target.objectsSnapshot);

    if (!dryRun) {
      this.objects = cloneObjects(target.objectsSnapshot);
      this.activeCheckpointId = target.id;
      const activeObj =
        this.objects.find((o) => o.selectedInViewport)?.name ??
        this.objects[this.objects.length - 1]?.name ??
        '—';
      this.digest = {
        ...this.digest,
        revision: target.revision,
        objectCount: this.objects.length,
        activeObject: activeObj,
        lastUpdated: formatTime(now, this.locale),
      };
    }

    const event: BridgeEvent = {
      id: generateId('evt_undo'),
      timestamp: formatTime(now, this.locale),
      createdAt: now.getTime(),
      tool: 'rollback',
      summary: dryRun
        ? isEn
          ? `[Dry Run] Rollback plan to rev. #${target.revision} ("${target.title}")`
          : `[Dry Run] План відкату до рев. #${target.revision} («${target.title}»)`
        : isEn
          ? `Rolled back to rev. #${target.revision} ("${target.title}", ${target.objectsSnapshot.length} obj.)`
          : `Відкат до ревізії #${target.revision} («${target.title}», ${target.objectsSnapshot.length} обʼєкт.)`,
      status: 'ok',
      durationMs: 58 + Math.floor(Math.random() * 14),
      tokensDelta: 12,
      dryRun,
      code: dryRun
        ? `${isEn ? '# DRY RUN: verify checkpoint without mutating scene' : '# DRY RUN: перевірка контрольної точки без змін сцени'}\nfrom blender_mcp import bl_kit\nplan = bl_kit.history.preview_rollback(revision=${target.revision})\n# ${formatDiffSummary(diff, this.locale)}`
        : `import bpy
from blender_mcp import bl_kit

restored = bl_kit.history.rollback_to_revision(${target.revision})
bpy.context.view_layer.update()
# ${formatDiffSummary(diff, this.locale)}
print(f"Restored revision #{restored.revision} ({restored.objects_count} objects)")`,
      preview: {
        label: isEn
          ? `Revision #${target.revision} · ${target.title}`
          : `Ревізія #${target.revision} · ${target.title}`,
        objectCount: target.objectsSnapshot.length,
        activeObject: this.digest.activeObject,
        renderEngine: 'EEVEE_NEXT',
        capturedAt: formatTime(now, this.locale),
        variant: 'wireframe',
        objectsSnapshot: cloneObjects(target.objectsSnapshot),
      },
    };

    this.status = 'idle';
    this.activeExecution = null;
    this.emitStatus();
    return {
      event,
      checkpoint: {
        ...target,
        objectsSnapshot: cloneObjects(target.objectsSnapshot),
      },
    };
  }

  async applyContextScope(
    config: ContextScopeConfig,
    digestText: string,
    tokenStats: TokenEstimateStats,
    dryRun: boolean
  ): Promise<BridgeEvent> {
    const isEn = this.locale === 'en';
    this.status = 'running';
    this.activeExecution = {
      tool: 'set_scope',
      label: dryRun
        ? isEn
          ? 'Dry Run: validating Context Scope'
          : 'Dry Run: перевірка Scope контексту'
        : isEn
          ? 'Sending Context Scope to MCP Bridge...'
          : 'Передача Context Scope у міст MCP...',
      startedAt: Date.now(),
      dryRun,
    };
    this.emitStatus();

    await delay(360);

    const now = new Date();
    const objectLinesCount = Math.max(0, tokenStats.digestLines - 1);

    if (!dryRun) {
      this.digest = {
        ...this.digest,
        activeDigestTokens: tokenStats.digestTokens,
        lastUpdated: formatTime(now, this.locale),
      };
    }

    const modeLabels: Record<ContextScopeConfig['mode'], string> = isEn
      ? {
          all: 'entire scene',
          collections: 'selected collections',
          selected: 'viewport selection',
        }
      : {
          all: 'уся сцена',
          collections: 'вибрані колекції',
          selected: 'тільки виділене',
        };

    const previewHeader = digestText.split('\n').slice(0, 4).join('\n');
    const code = `${
      dryRun
        ? isEn
          ? '# DRY RUN: verify Scope config without updating active context\n'
          : '# DRY RUN: перевірка конфігурації Scope без оновлення активного контексту\n'
        : ''
    }from blender_mcp import bl_kit

scope = bl_kit.context.set_scope(
    mode="${config.mode}",
    collections=${JSON.stringify(config.enabledCollectionIds)},
    excluded=${JSON.stringify(config.excludedObjectIds)},
    include_materials=${config.includeMaterials ? 'True' : 'False'},
    include_dimensions=${config.includeDimensions ? 'True' : 'False'},
    include_rotation=${config.includeRotation ? 'True' : 'False'},
)
# Digest: ~${tokenStats.digestTokens} tok (${isEn ? 'saved' : 'економія'} -${tokenStats.savingsPercent}% vs raw JSON ~${tokenStats.rawJsonTokens} tok)
"""
${previewHeader}${tokenStats.digestLines > 4 ? '\n...' : ''}
"""`;

    const event: BridgeEvent = {
      id: generateId('evt_scope'),
      timestamp: formatTime(now, this.locale),
      createdAt: now.getTime(),
      tool: 'set_scope',
      summary: dryRun
        ? isEn
          ? `[Dry Run] Verified Scope (${modeLabels[config.mode]}): ${objectLinesCount} obj., ~${tokenStats.digestTokens} tok`
          : `[Dry Run] Перевірено Scope (${modeLabels[config.mode]}): ${objectLinesCount} обʼєкт., ~${tokenStats.digestTokens} tok`
        : isEn
          ? `Sent Scope (${modeLabels[config.mode]}): ${objectLinesCount} obj., ~${tokenStats.digestTokens} tok (−${tokenStats.savingsPercent}%)`
          : `Передано Scope (${modeLabels[config.mode]}): ${objectLinesCount} обʼєкт., ~${tokenStats.digestTokens} tok (−${tokenStats.savingsPercent}%)`,
      status: 'ok',
      durationMs: 42 + Math.floor(Math.random() * 14),
      tokensDelta: tokenStats.digestTokens,
      dryRun,
      code,
    };

    this.status = 'idle';
    this.activeExecution = null;
    this.emitStatus();
    return event;
  }

  async simulateStepOk(dryRun: boolean): Promise<BridgeEvent> {
    const isEn = this.locale === 'en';
    const template = OK_STEP_TEMPLATES[this.okCursor % OK_STEP_TEMPLATES.length];
    this.okCursor += 1;

    const localizedSummary = template.summary[this.locale];
    const localizedTitle = template.checkpointTitle[this.locale];

    this.status = 'running';
    this.activeExecution = {
      tool: 'run_kit',
      label: dryRun ? `Dry Run: ${localizedSummary}` : localizedSummary,
      startedAt: Date.now(),
      dryRun,
    };
    this.emitStatus();

    await delay(700);

    const now = new Date();
    if (!dryRun) {
      const beforeObjects = cloneObjects(this.objects);
      this.applyMockSceneMutation(template);
      const diff = computeSceneObjectDiff(beforeObjects, this.objects);

      if (this.bridgeSettings.autoCheckpointBeforeAi) {
        const nextRev = this.getNextRevision();
        const newCheckpoint: SceneCheckpoint = {
          id: generateId('cp_auto'),
          revision: nextRev,
          timestamp: formatTime(now, this.locale),
          title: localizedTitle,
          source: 'auto',
          objectsSnapshot: cloneObjects(this.objects),
          deltaSummary: formatDiffSummary(diff, this.locale),
        };
        this.checkpoints = [...this.checkpoints, newCheckpoint];
        this.activeCheckpointId = newCheckpoint.id;
        this.enforceCheckpointRingBuffer();

        this.digest = {
          ...this.digest,
          revision: nextRev,
          objectCount: this.objects.length,
          activeObject: template.activeObject,
          lastUpdated: formatTime(now, this.locale),
        };
      } else {
        this.digest = {
          ...this.digest,
          objectCount: this.objects.length,
          activeObject: template.activeObject,
          lastUpdated: formatTime(now, this.locale),
        };
      }
    }

    const event: BridgeEvent = {
      id: generateId('evt_ok'),
      timestamp: formatTime(now, this.locale),
      createdAt: now.getTime(),
      tool: 'run_kit',
      summary: dryRun ? `[Dry Run] ${localizedSummary}` : localizedSummary,
      status: 'ok',
      durationMs: template.durationMs + Math.floor(Math.random() * 19) - 9,
      tokensDelta: template.tokensDelta,
      dryRun,
      code: dryRun
        ? `${
            isEn
              ? `# DRY RUN: simulation without mutating scene (revision #${this.digest.revision} unchanged)`
              : `# DRY RUN: симуляція без зміни сцени (ревізія #${this.digest.revision} незмінна)`
          }\n${template.code}`
        : template.code,
      preview: {
        label: dryRun
          ? `${isEn ? 'Simulation' : 'Симуляція'}: ${template.activeObject}`
          : `${isEn ? 'Active object' : 'Активний обʼєкт'}: ${template.activeObject}`,
        objectCount: this.objects.length,
        activeObject: dryRun ? this.digest.activeObject : template.activeObject,
        renderEngine: 'EEVEE_NEXT',
        capturedAt: formatTime(now, this.locale),
        variant: template.variant,
        objectsSnapshot: cloneObjects(this.objects),
      },
    };

    this.status = 'idle';
    this.activeExecution = null;
    this.emitStatus();
    return event;
  }

  async simulateStepError(dryRun: boolean): Promise<BridgeEvent> {
    const isEn = this.locale === 'en';
    const template = ERROR_TEMPLATES[this.errCursor % ERROR_TEMPLATES.length];
    this.errCursor += 1;

    this.status = 'running';
    this.activeExecution = {
      tool: 'run_kit',
      label: isEn
        ? 'Executing Python snippet in Blender...'
        : 'Виконання Python-фрагмента у Blender...',
      startedAt: Date.now(),
      dryRun,
    };
    this.emitStatus();

    await delay(560);

    const now = new Date();
    const localizedSummary = template.summary[this.locale];
    const event: BridgeEvent = {
      id: generateId('evt_err'),
      timestamp: formatTime(now, this.locale),
      createdAt: now.getTime(),
      tool: 'run_kit',
      summary: dryRun ? `[Dry Run] ${localizedSummary}` : localizedSummary,
      status: 'error',
      durationMs: template.durationMs,
      tokensDelta: template.tokensDelta,
      dryRun,
      code: dryRun
        ? `${
            isEn
              ? '# DRY RUN: Blender 4.2 API call check'
              : '# DRY RUN: перевірка виклику API Blender 4.2'
          }\n${template.code}`
        : template.code,
      errorSummary: template.errorSummary[this.locale],
      traceback: template.traceback[this.locale],
    };

    this.status = 'error';
    this.activeExecution = null;
    this.emitStatus();
    return event;
  }

  async runMacro(macro: DeckMacro, dryRun: boolean): Promise<BridgeEvent> {
    const isEn = this.locale === 'en';
    this.status = 'running';
    this.activeExecution = {
      tool: 'run_macro',
      label: dryRun
        ? `Dry Run: ${macro.name}`
        : `${isEn ? 'Macro' : 'Макрос'}: ${macro.name}`,
      startedAt: Date.now(),
      dryRun,
    };
    this.emitStatus();

    await delay(350);

    const now = new Date();
    const beforeObjects = cloneObjects(this.objects);
    let mutatesScene = false;
    let extraNote = '';
    let attachPreview = false;

    if (!dryRun) {
      if (macro.id === 'macro_three_point') {
        mutatesScene = true;
        this.applyMockSceneMutation(OK_STEP_TEMPLATES[2]);
      } else if (macro.id === 'macro_drop_z0') {
        mutatesScene = true;
        this.objects = this.objects.map((obj) => {
          if (obj.selectedInViewport && obj.type === 'MESH') {
            const groundedZ = Math.round((obj.dimensions[2] / 2) * 100) / 100;
            return {
              ...obj,
              location: [obj.location[0], obj.location[1], groundedZ],
            };
          }
          return obj;
        });
      } else if (macro.id === 'macro_bevel_smooth') {
        mutatesScene = true;
        this.applyMockSceneMutation(OK_STEP_TEMPLATES[1]);
      } else if (macro.id === 'macro_clear_col') {
        const beforeCount = this.objects.length;
        this.objects = this.objects.filter(
          (obj) =>
            obj.collectionId !== 'col_props' ||
            obj.type === 'CAMERA' ||
            obj.type === 'LIGHT'
        );
        mutatesScene = this.objects.length !== beforeCount;
        const removedCount = beforeCount - this.objects.length;
        extraNote = isEn
          ? `removed ${removedCount} obj.`
          : `видалено ${removedCount} обʼєкт.`;
      } else if (macro.id === 'macro_toggle_render') {
        this.renderEngine =
          this.renderEngine === 'EEVEE_NEXT' ? 'CYCLES' : 'EEVEE_NEXT';
        extraNote = `${isEn ? 'engine' : 'рушій'}: ${
          this.renderEngine === 'CYCLES' ? 'Cycles (GPU)' : 'EEVEE Next'
        }`;
      } else if (macro.id === 'macro_preview_2x2') {
        attachPreview = true;
        extraNote = isEn ? '4 views updated' : '4 ракурси оновлено';
      } else if (macro.category !== 'render') {
        mutatesScene = true;
        const target = this.objects.find((o) => o.selectedInViewport && o.type === 'MESH');
        if (target) {
          this.objects = this.objects.map((obj) =>
            obj.id === target.id
              ? {
                  ...obj,
                  location: [
                    obj.location[0],
                    obj.location[1],
                    Math.round((obj.location[2] + 0.01) * 100) / 100,
                  ],
                }
              : obj
          );
        }
      }

      if (mutatesScene && this.bridgeSettings.autoCheckpointBeforeAi) {
        const diff = computeSceneObjectDiff(beforeObjects, this.objects);
        const nextRev = this.getNextRevision();
        const checkpoint: SceneCheckpoint = {
          id: generateId('cp_macro'),
          revision: nextRev,
          timestamp: formatTime(now, this.locale),
          title: `${isEn ? 'Macro' : 'Макрос'}: ${macro.name}`,
          source: 'auto',
          objectsSnapshot: cloneObjects(this.objects),
          deltaSummary: formatDiffSummary(diff, this.locale),
        };
        this.checkpoints = [...this.checkpoints, checkpoint];
        this.activeCheckpointId = checkpoint.id;
        this.enforceCheckpointRingBuffer();
        this.digest = {
          ...this.digest,
          revision: nextRev,
          objectCount: this.objects.length,
          lastUpdated: formatTime(now, this.locale),
        };
      } else if (mutatesScene) {
        this.digest = {
          ...this.digest,
          objectCount: this.objects.length,
          lastUpdated: formatTime(now, this.locale),
        };
      }
    }

    const event: BridgeEvent = {
      id: generateId('evt_macro'),
      timestamp: formatTime(now, this.locale),
      createdAt: now.getTime(),
      tool: 'run_macro',
      summary: dryRun
        ? isEn
          ? `[Dry Run] Macro "${macro.name}" (0 tok · no scene changes)`
          : `[Dry Run] Макрос «${macro.name}» (0 tok · без змін сцени)`
        : isEn
          ? `Macro "${macro.name}"${extraNote ? ` · ${extraNote}` : ''} (0 tok · saved ~${macro.estimatedSavedTokens} tok)`
          : `Макрос «${macro.name}»${extraNote ? ` · ${extraNote}` : ''} (0 tok · зекономлено ~${macro.estimatedSavedTokens} tok)`,
      status: 'ok',
      durationMs: 36 + Math.floor(Math.random() * 24),
      tokensDelta: 0,
      dryRun,
      code: dryRun
        ? `${
            isEn
              ? `# DRY RUN: validate macro "${macro.name}" without scene changes`
              : `# DRY RUN: перевірка макроса «${macro.name}» без змін сцени`
          }\n${macro.code}`
        : `# ${isEn ? 'Macro' : 'Макрос'}: ${macro.name} (0 LLM tok)\n${macro.code}`,
      preview:
        attachPreview || mutatesScene
          ? {
              label: `${isEn ? 'Macro' : 'Макрос'}: ${macro.name}`,
              objectCount: this.objects.length,
              activeObject: this.digest.activeObject,
              renderEngine: this.renderEngine,
              capturedAt: formatTime(now, this.locale),
              variant: macro.category === 'lighting' ? 'lighting' : 'wireframe',
              objectsSnapshot: cloneObjects(this.objects),
            }
          : undefined,
    };

    this.status = 'idle';
    this.activeExecution = null;
    this.emitStatus();
    return event;
  }

  async triggerUndo(dryRun: boolean): Promise<BridgeEvent> {
    const isEn = this.locale === 'en';
    const sorted = [...this.checkpoints].sort((a, b) => a.revision - b.revision);
    const currentIndex = sorted.findIndex((cp) => cp.id === this.activeCheckpointId);

    if (currentIndex <= 0) {
      const first = sorted[0];
      throw new HistoryStartError(
        first
          ? isEn
            ? `Earliest revision is already active (#${first.revision} · "${first.title}").`
            : `Вже активна найперша ревізія (#${first.revision} · «${first.title}»).`
          : isEn
            ? 'No previous checkpoints available for rollback.'
            : 'Немає попередніх чекпойнтів для відкату.'
      );
    }

    const previousCheckpoint = sorted[currentIndex - 1];
    const { event } = await this.rollbackToCheckpoint(previousCheckpoint.id, dryRun);
    return event;
  }

  async capturePreview2x2(dryRun: boolean): Promise<BridgeEvent> {
    const isEn = this.locale === 'en';
    this.status = 'running';
    this.activeExecution = {
      tool: 'preview_2x2',
      label: isEn
        ? 'Capturing 2×2 viewport preview...'
        : 'Захоплення 2×2 превʼю вʼюпорту...',
      startedAt: Date.now(),
      dryRun,
    };
    this.emitStatus();

    await delay(580);

    const now = new Date();
    const variants: PreviewSceneSnapshot['variant'][] = ['desk', 'bevel', 'lighting', 'wireframe'];
    const variant = variants[this.digest.revision % variants.length];

    const event: BridgeEvent = {
      id: generateId('evt_prev'),
      timestamp: formatTime(now, this.locale),
      createdAt: now.getTime(),
      tool: 'preview_2x2',
      summary: dryRun
        ? isEn
          ? '[Dry Run] Simulated 2×2 preview capture (4 cameras)'
          : '[Dry Run] Симуляція захоплення 2×2 превʼю (4 камери)'
        : isEn
          ? `Captured 2×2 scene preview (${this.objects.length} objects)`
          : `Захоплення 2×2 превʼю сцени (${this.objects.length} обʼєктів)`,
      status: 'ok',
      durationMs: 174,
      tokensDelta: 108,
      dryRun,
      code: `import bpy
from blender_mcp import bl_kit

preview = bl_kit.viewport.capture_quad_2x2(
    views=("PERSP", "TOP", "FRONT", "RIGHT"),
    resolution=(512, 512),
    active_object="${this.digest.activeObject}",
    dry_run=${dryRun ? 'True' : 'False'}
)`,
      preview: {
        label: isEn
          ? `2×2 Preview · Revision #${this.digest.revision}`
          : `2×2 Превʼю · Ревізія #${this.digest.revision}`,
        objectCount: this.objects.length,
        activeObject: this.digest.activeObject,
        renderEngine: 'EEVEE_NEXT',
        capturedAt: formatTime(now, this.locale),
        variant,
        objectsSnapshot: cloneObjects(this.objects),
      },
    };

    this.status = 'idle';
    this.activeExecution = null;
    this.emitStatus();
    return event;
  }
}
