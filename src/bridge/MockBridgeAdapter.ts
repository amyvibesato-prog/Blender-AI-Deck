import type {
  ActiveExecution,
  BridgeConnectionStatus,
  BridgeEvent,
  PreviewSceneSnapshot,
  SceneDigestSummary,
} from '../types';
import type { BridgeAdapter, BridgeStatusListener } from './BridgeAdapter';

interface MockStepTemplate {
  summary: string;
  activeObject: string;
  objectDelta: number;
  tokensDelta: number;
  durationMs: number;
  variant: PreviewSceneSnapshot['variant'];
  code: string;
}

interface MockErrorTemplate {
  summary: string;
  errorSummary: string;
  tokensDelta: number;
  durationMs: number;
  code: string;
  traceback: string;
}

const OK_STEP_TEMPLATES: MockStepTemplate[] = [
  {
    summary: 'Створення робочого столу (1.6×0.8×0.75 м) із дубовим матеріалом',
    activeObject: 'Studio_Desk_Main',
    objectDelta: 1,
    tokensDelta: 48,
    durationMs: 142,
    variant: 'desk',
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
bl_kit.materials.assign_pbr(
    desk,
    preset="oak_matte",
    roughness=0.42
)
bpy.context.view_layer.update()`,
  },
  {
    summary: 'Додавання фасок Bevel (3 сегменти) та зважених нормалей',
    activeObject: 'Studio_Desk_Main',
    objectDelta: 0,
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
    summary: 'Налаштування 3-точкового студійного освітлення (Key / Fill / Rim)',
    activeObject: 'Key_Area_Light',
    objectDelta: 3,
    tokensDelta: 62,
    durationMs: 164,
    variant: 'lighting',
    code: `import bpy
from blender_mcp import bl_kit

rig = bl_kit.lighting.setup_three_point(
    target=(0.0, 0.0, 0.75),
    key_energy=320.0,
    fill_energy=95.0,
    rim_energy=180.0,
    key_temp_k=5400,
    rim_temp_k=6800
)
bpy.context.scene.render.engine = "BLENDER_EEVEE_NEXT"
bpy.context.scene.view_settings.look = "AgX - Medium High Contrast"`,
  },
  {
    summary: 'Додавання широкоформатного монітора та алюмінієвої стійки',
    activeObject: 'Monitor_34_Curved',
    objectDelta: 2,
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
    summary: 'Помилка призначення шейдера: застарілий сокет Principled BSDF у Blender 4.x',
    errorSummary: "KeyError: \"key 'Specular' not found\" у вузлі Principled BSDF (Blender 4.2)",
    tokensDelta: 29,
    durationMs: 84,
    code: `import bpy

mat = bpy.data.materials.new(name="Anodized_Frame")
mat.use_nodes = True
bsdf = mat.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Base Color"].default_value = (0.14, 0.16, 0.20, 1.0)
bsdf.inputs["Specular"].default_value = 0.65
bsdf.inputs["Roughness"].default_value = 0.24`,
    traceback: `Traceback (most recent call last):
  File "<mcp_runner>/bl_kit/executor.py", line 114, in exec_snippet
    exec(compiled, namespace)
  File "<llm_step_04>", line 7, in <module>
    bsdf.inputs["Specular"].default_value = 0.65
KeyError: "bpy_prop_collection[key]: key 'Specular' not found"

Підказка API Blender 4.x: сокет 'Specular' перейменовано на 'Specular IOR Level'.`,
  },
  {
    summary: 'Помилка згладжування сітки: видалений атрибут use_auto_smooth у Blender 4.1+',
    errorSummary: "AttributeError: 'Mesh' object has no attribute 'use_auto_smooth'",
    tokensDelta: 24,
    durationMs: 71,
    code: `import bpy

obj = bpy.data.objects["Studio_Desk_Main"]
mesh = obj.data
mesh.use_auto_smooth = True
mesh.auto_smooth_angle = 0.610865`,
    traceback: `Traceback (most recent call last):
  File "<mcp_runner>/bl_kit/executor.py", line 114, in exec_snippet
    exec(compiled, namespace)
  File "<llm_step_07>", line 5, in <module>
    mesh.use_auto_smooth = True
AttributeError: 'Mesh' object has no attribute 'use_auto_smooth'

Підказка API Blender 4.1+: використовуйте модифікатор 'Smooth by Angle' або bl_kit.mesh.shade_auto_smooth().`,
  },
];

function formatTime(date: Date): string {
  return date.toLocaleTimeString('uk-UA', {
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

export function createInitialSeedEvents(): BridgeEvent[] {
  const now = Date.now();
  const t1 = new Date(now - 95_000);
  const t2 = new Date(now - 64_000);
  const t3 = new Date(now - 38_000);
  const t4 = new Date(now - 12_000);

  return [
    {
      id: 'seed_run_kit_01',
      timestamp: formatTime(t4),
      createdAt: t4.getTime(),
      tool: 'run_kit',
      summary: OK_STEP_TEMPLATES[0].summary,
      status: 'ok',
      durationMs: 142,
      tokensDelta: 48,
      dryRun: false,
      code: OK_STEP_TEMPLATES[0].code,
      preview: {
        label: 'Студійний стіл · 4 ракурси',
        objectCount: 7,
        activeObject: 'Studio_Desk_Main',
        renderEngine: 'EEVEE_NEXT',
        capturedAt: formatTime(t4),
        variant: 'desk',
      },
    },
    {
      id: 'seed_preview_02',
      timestamp: formatTime(t3),
      createdAt: t3.getTime(),
      tool: 'preview_2x2',
      summary: 'Захоплення 2×2 ортографічного превʼю сцени (1024×1024)',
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
        label: 'Контакт-лист 2×2 · Перспектива / Зверху / Спереду / Справа',
        objectCount: 7,
        activeObject: 'Studio_Desk_Main',
        renderEngine: 'EEVEE_NEXT',
        capturedAt: formatTime(t3),
        variant: 'wireframe',
      },
    },
    {
      id: 'seed_digest_03',
      timestamp: formatTime(t2),
      createdAt: t2.getTime(),
      tool: 'get_digest',
      summary: 'Отримано компактний дайджест сцени (6 обʼєктів, EEVEE Next)',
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
# Повернено 6 об'єктів, 3 матеріали, активна колекція: "Workspace"`,
    },
    {
      id: 'seed_bevel_04',
      timestamp: formatTime(t1),
      createdAt: t1.getTime(),
      tool: 'run_kit',
      summary: OK_STEP_TEMPLATES[1].summary,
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
  private status: BridgeConnectionStatus = 'idle';
  private activeExecution: ActiveExecution | null = null;
  private listeners = new Set<BridgeStatusListener>();
  private okCursor = 1;
  private errCursor = 0;
  private digest: SceneDigestSummary = {
    revision: 4,
    objectCount: 7,
    activeObject: 'Studio_Desk_Main',
    blenderVersion: '4.2.3 LTS',
    lastUpdated: formatTime(new Date()),
  };

  private emitStatus(): void {
    for (const listener of this.listeners) {
      listener(this.status, this.activeExecution);
    }
  }

  async connect(): Promise<void> {
    this.status = 'idle';
    this.activeExecution = null;
    this.emitStatus();
  }

  async disconnect(): Promise<void> {
    this.status = 'disconnected';
    this.activeExecution = null;
    this.emitStatus();
  }

  getStatus(): BridgeConnectionStatus {
    return this.status;
  }

  getSceneDigest(): SceneDigestSummary {
    return { ...this.digest };
  }

  onStatusChange(listener: BridgeStatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async simulateStepOk(dryRun: boolean): Promise<BridgeEvent> {
    const template = OK_STEP_TEMPLATES[this.okCursor % OK_STEP_TEMPLATES.length];
    this.okCursor += 1;

    this.status = 'running';
    this.activeExecution = {
      tool: 'run_kit',
      label: dryRun ? `Dry Run: ${template.summary}` : template.summary,
      startedAt: Date.now(),
      dryRun,
    };
    this.emitStatus();

    await delay(700);

    const now = new Date();
    if (!dryRun) {
      this.digest = {
        ...this.digest,
        revision: this.digest.revision + 1,
        objectCount: Math.max(1, this.digest.objectCount + template.objectDelta),
        activeObject: template.activeObject,
        lastUpdated: formatTime(now),
      };
    }

    const event: BridgeEvent = {
      id: generateId('evt_ok'),
      timestamp: formatTime(now),
      createdAt: now.getTime(),
      tool: 'run_kit',
      summary: dryRun ? `[Dry Run] ${template.summary}` : template.summary,
      status: 'ok',
      durationMs: template.durationMs + Math.floor(Math.random() * 19) - 9,
      tokensDelta: template.tokensDelta,
      dryRun,
      code: dryRun
        ? `# DRY RUN: симуляція без зміни сцени (ревізія #${this.digest.revision} незмінна)\n${template.code}`
        : template.code,
      preview: {
        label: dryRun ? `Симуляція: ${template.activeObject}` : `Активний обʼєкт: ${template.activeObject}`,
        objectCount: this.digest.objectCount,
        activeObject: dryRun ? this.digest.activeObject : template.activeObject,
        renderEngine: 'EEVEE_NEXT',
        capturedAt: formatTime(now),
        variant: template.variant,
      },
    };

    this.status = 'idle';
    this.activeExecution = null;
    this.emitStatus();
    return event;
  }

  async simulateStepError(dryRun: boolean): Promise<BridgeEvent> {
    const template = ERROR_TEMPLATES[this.errCursor % ERROR_TEMPLATES.length];
    this.errCursor += 1;

    this.status = 'running';
    this.activeExecution = {
      tool: 'run_kit',
      label: 'Виконання Python-фрагмента у Blender...',
      startedAt: Date.now(),
      dryRun,
    };
    this.emitStatus();

    await delay(560);

    const now = new Date();
    const event: BridgeEvent = {
      id: generateId('evt_err'),
      timestamp: formatTime(now),
      createdAt: now.getTime(),
      tool: 'run_kit',
      summary: dryRun ? `[Dry Run] ${template.summary}` : template.summary,
      status: 'error',
      durationMs: template.durationMs,
      tokensDelta: template.tokensDelta,
      dryRun,
      code: dryRun
        ? `# DRY RUN: перевірка виклику API Blender 4.2\n${template.code}`
        : template.code,
      errorSummary: template.errorSummary,
      traceback: template.traceback,
    };

    this.status = 'error';
    this.activeExecution = null;
    this.emitStatus();
    return event;
  }

  async triggerUndo(dryRun: boolean): Promise<BridgeEvent> {
    this.status = 'running';
    this.activeExecution = {
      tool: 'rollback',
      label: dryRun ? 'Dry Run: перевірка відкату AI Undo' : 'Відкат останнього кроку AI...',
      startedAt: Date.now(),
      dryRun,
    };
    this.emitStatus();

    await delay(420);

    const now = new Date();
    const previousRevision = Math.max(1, this.digest.revision - 1);
    if (!dryRun && this.digest.revision > 1) {
      this.digest = {
        ...this.digest,
        revision: previousRevision,
        objectCount: Math.max(1, this.digest.objectCount - 1),
        lastUpdated: formatTime(now),
      };
    }

    const event: BridgeEvent = {
      id: generateId('evt_undo'),
      timestamp: formatTime(now),
      createdAt: now.getTime(),
      tool: 'rollback',
      summary: dryRun
        ? `[Dry Run] План відкату до ревізії #${previousRevision} (без змін сцени)`
        : `AI Undo: сцену повернено до ревізії #${this.digest.revision}`,
      status: 'ok',
      durationMs: 64,
      tokensDelta: 12,
      dryRun,
      code: dryRun
        ? `# DRY RUN: перевірка контрольної точки без виконання bpy.ops.ed.undo()\nfrom blender_mcp import bl_kit\ncheckpoint = bl_kit.history.peek_previous()\nprint("Target revision:", checkpoint.revision)`
        : `import bpy
from blender_mcp import bl_kit

restored = bl_kit.history.rollback_last_ai_step()
bpy.context.view_layer.update()
print(f"Restored revision #{restored.revision} ({restored.objects_count} objects)")`,
    };

    this.status = 'idle';
    this.activeExecution = null;
    this.emitStatus();
    return event;
  }

  async capturePreview2x2(dryRun: boolean): Promise<BridgeEvent> {
    this.status = 'running';
    this.activeExecution = {
      tool: 'preview_2x2',
      label: 'Захоплення 2×2 превʼю вʼюпорту...',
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
      timestamp: formatTime(now),
      createdAt: now.getTime(),
      tool: 'preview_2x2',
      summary: dryRun
        ? '[Dry Run] Симуляція захоплення 2×2 превʼю (4 камери)'
        : `Захоплення 2×2 превʼю сцени (${this.digest.objectCount} обʼєктів)`,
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
        label: `2×2 Превʼю · Ревізія #${this.digest.revision}`,
        objectCount: this.digest.objectCount,
        activeObject: this.digest.activeObject,
        renderEngine: 'EEVEE_NEXT',
        capturedAt: formatTime(now),
        variant,
      },
    };

    this.status = 'idle';
    this.activeExecution = null;
    this.emitStatus();
    return event;
  }
}
