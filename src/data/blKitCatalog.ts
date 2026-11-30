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
  {
    id: 'macro_apply_scale',
    name: 'Apply Scale (1:1:1)',
    description:
      'Фіксує поточний масштаб усіх виділених обʼєктів як (1, 1, 1), щоб модифікатори Bevel та текстури не спотворювались.',
    category: 'geometry',
    isBuiltIn: true,
    estimatedSavedTokens: 130,
    code: `import bpy

selected = list(bpy.context.selected_objects)
if selected:
    if bpy.context.view_layer.objects.active not in selected:
        bpy.context.view_layer.objects.active = selected[0]
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    print(f"Applied scale (1:1:1) to {len(selected)} object(s)")`,
  },
  {
    id: 'macro_origin_bottom',
    name: 'Origin у низ по центру',
    description:
      'Переносить опорну точку (pivot) виділених мешів у центр нижньої межі bounding box.',
    category: 'geometry',
    isBuiltIn: true,
    estimatedSavedTokens: 180,
    code: `import bpy
from mathutils import Vector

scene = bpy.context.scene
saved_cursor = scene.cursor.location.copy()
meshes = [o for o in bpy.context.selected_objects if o.type == "MESH"]

for obj in meshes:
    corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    min_x = min(v.x for v in corners)
    max_x = max(v.x for v in corners)
    min_y = min(v.y for v in corners)
    max_y = max(v.y for v in corners)
    min_z = min(v.z for v in corners)

    scene.cursor.location = Vector(((min_x + max_x) * 0.5, (min_y + max_y) * 0.5, min_z))
    with bpy.context.temp_override(selected_objects=[obj], active_object=obj):
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")

scene.cursor.location = saved_cursor`,
  },
  {
    id: 'macro_fix_mesh',
    name: 'Полагодити меш (Merge + Normals)',
    description:
      'Зливає дублікати вершин на малій відстані (0.1 мм) та перераховує нормалі назовні для виділених мешів.',
    category: 'geometry',
    isBuiltIn: true,
    estimatedSavedTokens: 170,
    code: `import bpy
import bmesh

meshes = [o for o in bpy.context.selected_objects if o.type == "MESH"]
for obj in meshes:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0001)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
print(f"Fixed {len(meshes)} mesh(es): merged doubles & recalculated normals")`,
  },
  {
    id: 'macro_mirror_x',
    name: 'Mirror по осі X',
    description:
      'Додає модифікатор симетрії Mirror по осі X із увімкненим Clipping на активний меш-обʼєкт.',
    category: 'geometry',
    isBuiltIn: true,
    estimatedSavedTokens: 150,
    code: `import bpy

obj = bpy.context.active_object
if obj and obj.type == "MESH":
    mod = obj.modifiers.get("Mirror_X") or obj.modifiers.new("Mirror_X", "MIRROR")
    mod.use_axis[0] = True
    mod.use_axis[1] = False
    mod.use_axis[2] = False
    mod.use_clip = True
    print(f"Mirror X (Clipping) enabled on {obj.name}")`,
  },
  {
    id: 'macro_purge_orphans',
    name: 'Вичистити сміття (Purge)',
    description:
      'Видаляє невикористані меші, матеріали й текстури (Orphan Data), щоб зменшити розмір сцени.',
    category: 'scene',
    isBuiltIn: true,
    estimatedSavedTokens: 120,
    code: `import bpy

bpy.ops.outliner.orphans_purge(
    do_local_ids=True,
    do_linked_ids=True,
    do_recursive=True,
)
print("Purged unused orphan data blocks")`,
  },
  {
    id: 'macro_wireframe_overlay',
    name: 'Сітка поверх геометрії',
    description:
      'Вмикає або вимикає відображення ребер (Wireframe Overlay) у всіх 3D-вʼюпортах для перевірки топології.',
    category: 'scene',
    isBuiltIn: true,
    estimatedSavedTokens: 110,
    code: `import bpy

spaces = [
    area.spaces.active
    for area in bpy.context.screen.areas
    if area.type == "VIEW_3D" and area.spaces.active
]
if spaces:
    next_state = not spaces[0].overlay.show_wireframes
    for space in spaces:
        space.overlay.show_wireframes = next_state
    print(f"Wireframe overlay: {'ON' if next_state else 'OFF'}")`,
  },
  {
    id: 'macro_auto_rename',
    name: 'Auto-Rename по колекції',
    description:
      'Акуратно перейменовує виділені обʼєкти за назвою їхньої колекції (Props_01, Props_02), прибираючи Cube.001.',
    category: 'scene',
    isBuiltIn: true,
    estimatedSavedTokens: 160,
    code: `import bpy
from collections import defaultdict

groups = defaultdict(list)
for obj in bpy.context.selected_objects:
    col_name = obj.users_collection[0].name if obj.users_collection else "Scene"
    groups[col_name].append(obj)

for col_name, objs in groups.items():
    for idx, obj in enumerate(sorted(objs, key=lambda o: o.name), start=1):
        obj.name = f"{col_name}_{idx:02d}"
print(f"Renamed {sum(len(v) for v in groups.values())} object(s) by collection")`,
  },
  {
    id: 'macro_frame_camera',
    name: 'Навести камеру на виділене',
    description:
      'Підлаштовує активну камеру так, щоб виділені обʼєкти (або вся сцена) ідеально потрапили в кадр.',
    category: 'render',
    isBuiltIn: true,
    estimatedSavedTokens: 170,
    code: `import bpy

scene = bpy.context.scene
cam = scene.camera or next((o for o in scene.objects if o.type == "CAMERA"), None)
if cam is None:
    cam_data = bpy.data.cameras.new("Main_Camera")
    cam = bpy.data.objects.new("Main_Camera", cam_data)
    scene.collection.objects.link(cam)
scene.camera = cam

targets = list(bpy.context.selected_objects) or [
    o for o in scene.objects if o.type == "MESH"
]
if targets:
    with bpy.context.temp_override(selected_objects=targets, active_object=targets[0]):
        bpy.ops.view3d.camera_to_view_selected()
    print(f"Framed camera '{cam.name}' on {len(targets)} object(s)")`,
  },
  {
    id: 'macro_studio_backdrop',
    name: 'Студійний фон (Циклорама)',
    description:
      'Створює плавний вигнутий студійний фон-циклораму під обʼєктами для чистого предметного рендеру.',
    category: 'lighting',
    isBuiltIn: true,
    estimatedSavedTokens: 210,
    code: `import bpy
import bmesh
from blender_mcp import bl_kit

env_col = bpy.data.collections.get("Env") or bpy.context.scene.collection
mesh = bpy.data.meshes.new("Studio_Cyclorama_Mesh")
obj = bpy.data.objects.new("Studio_Cyclorama", mesh)
env_col.objects.link(obj)

bm = bmesh.new()
v0 = bm.verts.new((-3.5, -3.5, 0.0))
v1 = bm.verts.new((3.5, -3.5, 0.0))
v2 = bm.verts.new((3.5, 2.5, 0.0))
v3 = bm.verts.new((-3.5, 2.5, 0.0))
v4 = bm.verts.new((3.5, 2.5, 3.8))
v5 = bm.verts.new((-3.5, 2.5, 3.8))
bm.faces.new((v0, v1, v2, v3))
bm.faces.new((v3, v2, v4, v5))
bm.to_mesh(mesh)
bm.free()

bevel = obj.modifiers.new("Sweep_Bevel", "BEVEL")
bevel.width = 1.25
bevel.segments = 16
bevel.limit_method = "ANGLE"

for poly in mesh.polygons:
    poly.use_smooth = True

mat = bl_kit.make_mat("Studio_Cyclorama_Mat", color=(0.76, 0.78, 0.80), rough=0.88)
obj.data.materials.append(mat)`,
  },
  {
    id: 'macro_cycles_optix',
    name: 'Cycles Fast GPU (OptiX)',
    description:
      'Перемикає рендер на Cycles GPU (OptiX), вмикає шумодав OpenImageDenoise та 64 семпли для швидкого превʼю.',
    category: 'render',
    isBuiltIn: true,
    estimatedSavedTokens: 160,
    code: `import bpy

scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "GPU"
scene.cycles.samples = 64
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPENIMAGEDENOISE"

prefs = bpy.context.preferences.addons.get("cycles")
if prefs:
    cprefs = prefs.preferences
    for backend in ("OPTIX", "CUDA"):
        try:
            cprefs.compute_device_type = backend
            cprefs.get_devices()
            if any(d.type == backend for d in cprefs.devices):
                for dev in cprefs.devices:
                    dev.use = dev.type == backend
                break
        except Exception:
            continue
print("Cycles GPU configured:", scene.cycles.samples, "samples")`,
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
