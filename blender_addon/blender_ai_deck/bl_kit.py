"""Compact Blender 4.2+ / 5.x helper kit for Blender AI Deck."""

from __future__ import annotations

import math
from typing import Iterable, Sequence

import bpy
from mathutils import Vector


def _ensure_collection(name: str) -> bpy.types.Collection:
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(col)
    return col


def _link_exclusively(obj: bpy.types.Object, col: bpy.types.Collection) -> None:
    for existing in list(obj.users_collection):
        existing.objects.unlink(obj)
    col.objects.link(obj)


def clear_col(name: str, keep_lights: bool = True, keep_camera: bool = True) -> int:
    """Remove objects from collection `name`, optionally preserving lights and cameras."""
    col = bpy.data.collections.get(name)
    if col is None:
        return 0

    removed = 0
    for obj in list(col.objects):
        if keep_lights and obj.type == "LIGHT":
            continue
        if keep_camera and obj.type == "CAMERA":
            continue
        bpy.data.objects.remove(obj, do_unlink=True)
        removed += 1
    return removed


def make_mat(
    name: str,
    color: Sequence[float] = (0.5, 0.5, 0.5),
    rough: float = 0.45,
    metal: float = 0.0,
) -> bpy.types.Material:
    """Create or update a Principled BSDF material compatible with Blender 4.x and 5.x."""
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        nt.nodes.clear()
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    rgba = (
        float(color[0]),
        float(color[1]),
        float(color[2]),
        float(color[3]) if len(color) > 3 else 1.0,
    )
    bsdf.inputs["Base Color"].default_value = rgba
    if "Roughness" in bsdf.inputs:
        bsdf.inputs["Roughness"].default_value = float(rough)
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = float(metal)
    return mat


def add_mesh(
    kind: str,
    name: str,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    dim: Sequence[float] = (1.0, 1.0, 1.0),
    col: str = "Hero",
    mat: bpy.types.Material | str | None = None,
) -> bpy.types.Object:
    """Create a primitive mesh (box/cyl/plane/sphere) with exact dimensions in collection `col`."""
    kind_norm = kind.strip().lower()
    if kind_norm in ("box", "cube"):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=tuple(loc))
    elif kind_norm in ("cyl", "cylinder"):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.5, depth=1.0, location=tuple(loc))
    elif kind_norm == "plane":
        bpy.ops.mesh.primitive_plane_add(size=1.0, location=tuple(loc))
    elif kind_norm == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.5, location=tuple(loc))
    else:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=tuple(loc))

    obj = bpy.context.active_object
    obj.name = name

    dx, dy, dz = float(dim[0]), float(dim[1]), float(dim[2])
    if kind_norm == "plane":
        obj.dimensions = (dx, dy, 0.0)
    else:
        obj.dimensions = (dx, dy, dz)

    bpy.context.view_layer.update()
    target_col = _ensure_collection(col)
    _link_exclusively(obj, target_col)

    if mat is not None:
        mat_obj = bpy.data.materials.get(mat) if isinstance(mat, str) else mat
        if mat_obj is not None:
            if len(obj.data.materials) == 0:
                obj.data.materials.append(mat_obj)
            else:
                obj.data.materials[0] = mat_obj

    return obj


def bevel_smooth(
    obj: bpy.types.Object,
    width: float = 0.008,
    segments: int = 3,
    angle_deg: float = 35.0,
) -> bpy.types.Object:
    """Add Bevel + WeightedNormal + smooth shading compatible with Blender 4.1+ / 5.x."""
    if obj is None or obj.type != "MESH":
        return obj

    bev = obj.modifiers.get("AI_Bevel")
    if bev is None:
        bev = obj.modifiers.new(name="AI_Bevel", type="BEVEL")
    bev.width = float(width)
    bev.segments = int(segments)
    bev.limit_method = "ANGLE"
    bev.angle_limit = math.radians(float(angle_deg))
    bev.harden_normals = False

    wn = obj.modifiers.get("AI_WeightedNormal")
    if wn is None:
        wn = obj.modifiers.new(name="AI_WeightedNormal", type="WEIGHTED_NORMAL")
    wn.keep_sharp = True

    mesh = obj.data
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.update()
    return obj


def _aim_object_at(obj: bpy.types.Object, target: Sequence[float]) -> None:
    direction = Vector(target) - obj.location
    if direction.length < 1e-6:
        return
    rot_quat = direction.to_track_quat("-Z", "Y")
    obj.rotation_euler = rot_quat.to_euler()


def setup_three_point(
    target: Sequence[float] = (0.0, 0.0, 0.75),
    key_energy: float = 320.0,
    fill_energy: float = 95.0,
    rim_energy: float = 180.0,
) -> list[bpy.types.Object]:
    """Create or update a 3-point Key/Fill/Rim Area Light rig aimed at `target`."""
    col = _ensure_collection("Lights_Cam")
    tx, ty, tz = float(target[0]), float(target[1]), float(target[2])
    specs = [
        ("Key_Light", (tx + 2.2, ty - 2.4, tz + 2.4), float(key_energy), 1.6, (1.0, 0.96, 0.91)),
        ("Fill_Light", (tx - 2.5, ty - 1.8, tz + 1.4), float(fill_energy), 2.4, (0.88, 0.94, 1.0)),
        ("Rim_Light", (tx - 0.6, ty + 2.6, tz + 2.1), float(rim_energy), 1.2, (1.0, 0.98, 0.95)),
    ]

    created: list[bpy.types.Object] = []
    for name, loc, energy, size, color in specs:
        obj = bpy.data.objects.get(name)
        if obj is None or obj.type != "LIGHT":
            light_data = bpy.data.lights.new(name=name, type="AREA")
            obj = bpy.data.objects.new(name=name, object_data=light_data)
            col.objects.link(obj)
        else:
            _link_exclusively(obj, col)

        obj.location = loc
        obj.data.type = "AREA"
        obj.data.energy = energy
        obj.data.size = size
        obj.data.color = color
        _aim_object_at(obj, (tx, ty, tz))
        created.append(obj)

    return created


def set_cam(
    loc: Sequence[float] = (0.0, -2.8, 1.5),
    target: Sequence[float] = (0.0, 0.0, 0.75),
    lens: float = 50.0,
) -> bpy.types.Object:
    """Position and aim the active scene camera."""
    col = _ensure_collection("Lights_Cam")
    cam = bpy.context.scene.camera
    if cam is None or cam.type != "CAMERA":
        cam_data = bpy.data.cameras.new(name="Main_Camera")
        cam = bpy.data.objects.new(name="Main_Camera", object_data=cam_data)
        col.objects.link(cam)
        bpy.context.scene.camera = cam

    cam.location = (float(loc[0]), float(loc[1]), float(loc[2]))
    cam.data.lens = float(lens)
    _aim_object_at(cam, target)
    return cam


def _collection_color_tag(idx: int) -> str:
    tags = ("amber", "sky", "emerald", "violet")
    return tags[idx % len(tags)]


def get_scene_snapshot(revision: int = 1) -> dict:
    """Return SceneSnapshot dictionary matching Blender AI Deck TypeScript contract."""
    from datetime import datetime

    scene = bpy.context.scene
    selected_set = set(bpy.context.selected_objects)
    collections_out = []
    col_id_map: dict[str, str] = {}

    for idx, col in enumerate(bpy.data.collections):
        cid = f"col_{idx}_{col.name}"
        col_id_map[col.name] = cid
        collections_out.append(
            {
                "id": cid,
                "name": col.name,
                "colorTag": _collection_color_tag(idx),
            }
        )

    if not collections_out:
        collections_out.append({"id": "col_scene", "name": "Scene", "colorTag": "amber"})

    objects_out = []
    for obj in scene.objects:
        obj_type = obj.type if obj.type in ("MESH", "LIGHT", "CAMERA", "EMPTY") else "EMPTY"
        primary_col = obj.users_collection[0] if obj.users_collection else None
        cid = (
            col_id_map.get(primary_col.name, collections_out[0]["id"])
            if primary_col and primary_col != scene.collection
            else collections_out[0]["id"]
        )
        mat_name = None
        if obj.type == "MESH" and obj.data and len(obj.data.materials) > 0 and obj.data.materials[0]:
            mat_name = obj.data.materials[0].name

        energy = float(obj.data.energy) if obj.type == "LIGHT" and hasattr(obj.data, "energy") else None

        entry = {
            "id": f"obj_{obj.name}",
            "name": obj.name,
            "collectionId": cid,
            "type": obj_type,
            "location": [round(float(v), 3) for v in obj.location],
            "rotation": [round(math.degrees(float(v)), 1) for v in obj.rotation_euler],
            "dimensions": [round(float(v), 3) for v in obj.dimensions],
            "selectedInViewport": obj in selected_set,
        }
        if mat_name:
            entry["material"] = mat_name
        if energy is not None:
            entry["energy"] = round(energy, 1)
        objects_out.append(entry)

    ver = bpy.app.version
    return {
        "collections": collections_out,
        "objects": objects_out,
        "revision": revision,
        "blenderVersion": f"{ver[0]}.{ver[1]}.{ver[2]}",
        "capturedAt": datetime.now().strftime("%H:%M:%S"),
    }


def scene_digest(
    scope: str = "collections",
    cols: Iterable[str] | None = None,
    mats: bool = True,
    dims: bool = True,
) -> str:
    """Return an ultra-compact 1-line-per-object text digest to save 60-80% tokens."""
    scene = bpy.context.scene
    col_filter = set(cols) if cols else None
    selected_set = set(bpy.context.selected_objects)
    lines = [f"# SCENE DIGEST (scope={scope}, total={len(scene.objects)})"]

    for obj in scene.objects:
        col_names = [c.name for c in obj.users_collection]
        if scope == "selected" and obj not in selected_set:
            continue
        if scope == "collections" and col_filter is not None:
            if not any(c in col_filter for c in col_names):
                continue

        loc = ",".join(f"{v:.2f}" for v in obj.location)
        parts = [f"- {obj.name} [{obj.type}] col={col_names[0] if col_names else 'Scene'} pos=({loc})"]
        if dims and obj.type == "MESH":
            dim = ",".join(f"{v:.2f}" for v in obj.dimensions)
            parts.append(f"dim=({dim})")
        if mats and obj.type == "MESH" and obj.data and len(obj.data.materials) > 0 and obj.data.materials[0]:
            parts.append(f"mat={obj.data.materials[0].name}")
        if obj.type == "LIGHT" and hasattr(obj.data, "energy"):
            parts.append(f"energy={obj.data.energy:.0f}W")
        lines.append(" ".join(parts))

    return "\n".join(lines)


def preview_2x2(
    views: Sequence[str] = ("PERSP", "TOP", "FRONT", "RIGHT"),
    size: int = 512,
    wireframe: bool = True,
) -> dict:
    """Capture scene snapshot for 2x2 preview (and optionally viewport metadata)."""
    snap = get_scene_snapshot()
    return {
        "views": list(views),
        "size": int(size),
        "wireframe": bool(wireframe),
        "snapshot": snap,
    }
