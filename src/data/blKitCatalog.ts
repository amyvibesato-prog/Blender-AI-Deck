import type { BlKitSignature, DeckMacro } from '../types';

export const BUILT_IN_MACROS: DeckMacro[] = [
  {
    id: 'macro_three_point',
    name: '3-точкове студійне світло',
    description:
      'Створює збалансований риг Key / Fill / Rim Area Lights, націлений на центр робочої сцени.',
    category: 'lighting',
    isBuiltIn: true,
    estimatedSavedTokens: 220,
    code: `from blender_mcp import bl_kit

bl_kit.setup_three_point(
    target=(0.0, 0.0, 0.75),
    key_energy=350.0,
    fill_energy=95.0,
    rim_energy=180.0,
)`,
  },
  {
    id: 'macro_drop_z0',
    name: 'Посадити виділене на Z=0',
    description:
      'Вирівнює нижню межу bounding box усіх виділених обʼєктів точно по підлозі Z = 0.0 м.',
    category: 'geometry',
    isBuiltIn: true,
    estimatedSavedTokens: 160,
    code: `import bpy
from mathutils import Vector

for obj in bpy.context.selected_objects:
    corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    min_z = min(v.z for v in corners)
    obj.location.z -= min_z
bpy.context.view_layer.update()`,
  },
  {
    id: 'macro_bevel_smooth',
    name: 'Фаска Bevel + Smooth',
    description:
      'Додає акуратну фаску Bevel (8 мм, 3 сегменти) та зважені нормалі для активного мешу.',
    category: 'geometry',
    isBuiltIn: true,
    estimatedSavedTokens: 190,
    code: `import bpy
from blender_mcp import bl_kit

obj = bpy.context.active_object
if obj and obj.type == "MESH":
    bl_kit.bevel_smooth(obj, width=0.008, segments=3, angle_deg=35.0)`,
  },
  {
    id: 'macro_clear_col',
    name: 'Очистити активну колекцію',
    description:
      'Безпечно видаляє тимчасові обʼєкти в колекції Props без руйнування основної геометрії Hero.',
    category: 'scene',
    isBuiltIn: true,
    estimatedSavedTokens: 140,
    code: `from blender_mcp import bl_kit

removed = bl_kit.clear_col("Props", keep_camera=True, keep_lights=True)
print(f"Cleared {removed} objects from Props")`,
  },
  {
    id: 'macro_toggle_render',
    name: 'Перемкнути EEVEE ↔ Cycles',
    description:
      'Миттєво перемикає рушій рендеру між BLENDER_EEVEE_NEXT та CYCLES (GPU, 64 семпли).',
    category: 'render',
    isBuiltIn: true,
    estimatedSavedTokens: 150,
    code: `import bpy

scene = bpy.context.scene
if scene.render.engine == "BLENDER_EEVEE_NEXT":
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    scene.cycles.samples = 64
else:
    scene.render.engine = "BLENDER_EEVEE_NEXT"
print("Active engine:", scene.render.engine)`,
  },
  {
    id: 'macro_preview_2x2',
    name: 'Зняти 2×2 Превʼю',
    description:
      'Захоплює 4-ракурсний контакт-лист (Камера, Зверху, Спереду, Збоку) для візуальної перевірки.',
    category: 'render',
    isBuiltIn: true,
    estimatedSavedTokens: 120,
    code: `from blender_mcp import bl_kit

bl_kit.preview_2x2(
    views=("PERSP", "TOP", "FRONT", "RIGHT"),
    size=512,
    wireframe=True,
)`,
  },
];

export const BL_KIT_SIGNATURES: BlKitSignature[] = [
  {
    name: 'clear_col',
    signature: 'bl_kit.clear_col(name: str, keep_lights=True, keep_camera=True) -> int',
    description: 'Очищає вказану колекцію від старих обʼєктів перед повторною генерацією.',
    example: 'bl_kit.clear_col("Props", keep_lights=True)',
  },
  {
    name: 'make_mat',
    signature: 'bl_kit.make_mat(name: str, color=(0.5,0.5,0.5), rough=0.45, metal=0.0)',
    description: 'Створює або оновлює PBR-матеріал Principled BSDF (сумісний із Blender 4.x).',
    example: 'mat = bl_kit.make_mat("Oak_Matte", color=(0.42, 0.27, 0.14), rough=0.42)',
  },
  {
    name: 'add_mesh',
    signature: 'bl_kit.add_mesh(kind, name, loc=(0,0,0), dim=(1,1,1), col="Hero", mat=None)',
    description: 'Додає примітив (box/cyl/plane/sphere) із точними габаритами та колекцією.',
    example: 'desk = bl_kit.add_mesh("box", "Studio_Desk", loc=(0,0,0.75), dim=(1.6,0.8,0.05))',
  },
  {
    name: 'bevel_smooth',
    signature: 'bl_kit.bevel_smooth(obj, width=0.008, segments=3, angle_deg=35.0)',
    description: 'Додає модифікатор Bevel, Weighted Normal та коректне авто-згладжування для 4.1+.',
    example: 'bl_kit.bevel_smooth(desk, width=0.008, segments=3)',
  },
  {
    name: 'setup_three_point',
    signature: 'bl_kit.setup_three_point(target=(0,0,0.75), key_energy=320, fill_energy=95, rim_energy=180)',
    description: 'Розгортає 3-точкову схему освітлення Key / Fill / Rim із орієнтацією на ціль.',
    example: 'bl_kit.setup_three_point(target=(0, 0, 0.75), key_energy=350)',
  },
  {
    name: 'set_cam',
    signature: 'bl_kit.set_cam(loc=(0,-2.8,1.5), target=(0,0,0.75), lens=50.0)',
    description: 'Позиціонує активну камеру та наводить її на задану точку сцени.',
    example: 'bl_kit.set_cam(loc=(1.8, -2.6, 1.45), target=(0, 0, 0.75), lens=45)',
  },
  {
    name: 'scene_digest',
    signature: 'bl_kit.scene_digest(scope="collections", cols=None, mats=True, dims=True) -> str',
    description: 'Повертає ультракомпактний текстовий зріз сцени (1 рядок на обʼєкт).',
    example: 'print(bl_kit.scene_digest(scope="collections", cols=["Hero", "Props"]))',
  },
  {
    name: 'preview_2x2',
    signature: 'bl_kit.preview_2x2(views=("PERSP","TOP","FRONT","RIGHT"), size=512, wireframe=True)',
    description: 'Рендерить 4-ракурсний контакт-лист вʼюпорту для швидкої перевірки геометрії.',
    example: 'bl_kit.preview_2x2(size=512, wireframe=True)',
  },
];

export const BL_KIT_SYSTEM_CHEATSHEET = `# BLENDER MCP — bl_kit COMPACT PROTOCOL (Blender 4.2+)
Always prefer concise \`bl_kit\` helpers over verbose raw \`bpy\` boilerplate.
Use raw \`bpy\` ONLY when a specific low-level operation is not covered by \`bl_kit\`.

Import: \`from blender_mcp import bl_kit\`
Helpers:
- \`bl_kit.clear_col(name, keep_lights=True, keep_camera=True)\`
- \`bl_kit.make_mat(name, color=(r,g,b), rough=0.45, metal=0.0)\`
- \`bl_kit.add_mesh(kind, name, loc=(x,y,z), dim=(dx,dy,dz), col="Hero", mat=None)\`
- \`bl_kit.bevel_smooth(obj, width=0.008, segments=3, angle_deg=35.0)\`
- \`bl_kit.setup_three_point(target=(0,0,0.75), key_energy=320, fill_energy=95, rim_energy=180)\`
- \`bl_kit.set_cam(loc=(x,y,z), target=(tx,ty,tz), lens=50.0)\`
- \`bl_kit.scene_digest(scope="collections", cols=None, mats=True, dims=True)\`
- \`bl_kit.preview_2x2(views=("PERSP","TOP","FRONT","RIGHT"), size=512, wireframe=True)\`

Blender 4.x safety rules:
1. Principled BSDF uses "Specular IOR Level" (never "Specular").
2. Never use \`mesh.use_auto_smooth\`; use \`bl_kit.bevel_smooth()\`.
3. Keep scripts atomic, idempotent, and <= 25 lines per \`run_kit\` call.`;

export const BL_KIT_CHEATSHEET_TOKENS = Math.ceil(
  BL_KIT_SYSTEM_CHEATSHEET.length / 3.8
);
