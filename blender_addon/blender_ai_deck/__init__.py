bl_info = {
    "name": "Blender AI Deck Bridge",
    "author": "MonoVoice",
    "version": (1, 0, 0),
    "blender": (4, 2, 0),
    "location": "View3D > Sidebar (N) > AI Deck",
    "description": "TCP Bridge + bl_kit + AI Checkpoints for Blender AI Deck",
    "category": "3D View",
}

import contextlib
import io
import json
import os
import socket
import sys
import traceback
import types
from datetime import datetime

import bpy
from bpy.props import BoolProperty, IntProperty, StringProperty

from . import bl_kit

HOST = "127.0.0.1"
DEFAULT_PORT = 9878

_server_sock: socket.socket | None = None
_client_conns: list[tuple[socket.socket, bytes]] = []
_timer_registered = False
_revision = 1
_checkpoints: list[dict] = []
_active_cp_id: str | None = None
_active_scope: dict = {"mode": "all", "enabledCollectionIds": [], "excludedObjectIds": []}


def _build_scoped_digest(mats: bool | None = None, dims: bool | None = None) -> str:
    """Build Scene Digest strictly respecting the active Scope set in Blender AI Deck."""
    mode = _active_scope.get("mode", "all")
    use_mats = _active_scope.get("includeMaterials", True) if mats is None else bool(mats)
    use_dims = _active_scope.get("includeDimensions", True) if dims is None else bool(dims)
    enabled_cids = set(_active_scope.get("enabledCollectionIds") or [])
    excluded_oids = set(_active_scope.get("excludedObjectIds") or [])

    snap = bl_kit.get_scene_snapshot(_revision)
    col_names = {c["id"]: c["name"] for c in snap["collections"]}
    lines = [f"# SCENE DIGEST (scope={mode}, rev={_revision})"]
    included = 0

    for obj in snap["objects"]:
        if obj["id"] in excluded_oids:
            continue
        if mode == "selected" and not obj.get("selectedInViewport"):
            continue
        if mode == "collections" and enabled_cids and obj["collectionId"] not in enabled_cids:
            continue

        included += 1
        cname = col_names.get(obj["collectionId"], "Scene")
        loc = ",".join(f"{v:.2f}" for v in obj["location"])
        parts = [f"- {obj['name']} [{obj['type']}] col={cname} pos=({loc})"]
        if use_dims and obj["type"] == "MESH":
            dim = ",".join(f"{v:.2f}" for v in obj["dimensions"])
            parts.append(f"dim=({dim})")
        if use_mats and obj.get("material"):
            parts.append(f"mat={obj['material']}")
        if obj["type"] == "LIGHT" and "energy" in obj:
            parts.append(f"energy={obj['energy']:.0f}W")
        lines.append(" ".join(parts))

    if included == 0:
        lines.append("(no objects match active Scope)")
    return "\n".join(lines)


def _get_checkpoint_dir() -> str:
    base = "D:\\BlenderAIDeckData\\checkpoints" if os.path.exists("D:\\") else os.path.join(
        bpy.utils.user_resource("DATAFILES"), "blender_ai_deck_checkpoints"
    )
    os.makedirs(base, exist_ok=True)
    return base


def _ensure_bl_kit_importable() -> None:
    """Allow `from blender_mcp import bl_kit` and `import bl_kit` inside AI scripts."""
    if "bl_kit" not in sys.modules:
        sys.modules["bl_kit"] = bl_kit
    pkg = sys.modules.get("blender_mcp")
    if pkg is None:
        pkg = types.ModuleType("blender_mcp")
        sys.modules["blender_mcp"] = pkg
    setattr(pkg, "bl_kit", bl_kit)


def _create_checkpoint(title: str, source: str = "manual", strategy: str = "blender_undo_ram") -> dict:
    global _revision, _active_cp_id
    _revision += 1
    cp_id = f"cp_{int(datetime.now().timestamp() * 1000)}_{_revision}"
    snap = bl_kit.get_scene_snapshot(revision=_revision)
    file_path = None

    if strategy == "blender_undo_ram":
        try:
            bpy.ops.ed.undo_push(message=f"AI Deck: {title}")
        except Exception:
            pass
    elif strategy in ("collection_blend", "full_blend"):
        cp_dir = _get_checkpoint_dir()
        file_path = os.path.join(cp_dir, f"{cp_id}.blend")
        try:
            bpy.ops.wm.save_as_mainfile(filepath=file_path, copy=True, compress=True)
        except Exception:
            file_path = None

    cp = {
        "id": cp_id,
        "revision": _revision,
        "timestamp": datetime.now().strftime("%H:%M:%S"),
        "title": title or f"Checkpoint #{_revision}",
        "source": source,
        "objectsSnapshot": snap["objects"],
        "deltaSummary": f"{len(snap['objects'])} objects ({strategy})",
        "strategy": strategy,
        "filePath": file_path,
    }
    _checkpoints.append(cp)
    _active_cp_id = cp_id

    # Ring buffer prune for auto checkpoints (keep max 12)
    auto_cps = [c for c in _checkpoints if c.get("source") == "auto"]
    if len(auto_cps) > 12:
        to_remove = auto_cps[0]
        _checkpoints.remove(to_remove)
        if to_remove.get("filePath") and os.path.exists(to_remove["filePath"]):
            try:
                os.remove(to_remove["filePath"])
            except OSError:
                pass

    return cp


def _rollback_checkpoint(checkpoint_id: str, dry_run: bool = False, strategy: str = "blender_undo_ram") -> dict:
    global _active_cp_id
    target = None
    if checkpoint_id == "previous" and len(_checkpoints) >= 1:
        target = _checkpoints[-1]
    else:
        target = next((c for c in _checkpoints if c["id"] == checkpoint_id), None)

    if target is None:
        raise ValueError(f"Checkpoint '{checkpoint_id}' not found")

    if not dry_run:
        fp = target.get("filePath")
        if fp and os.path.exists(fp):
            bpy.ops.wm.open_mainfile(filepath=fp)
        else:
            try:
                bpy.ops.ed.undo()
            except Exception as exc:
                raise RuntimeError(f"Blender undo failed: {exc}") from exc
        _active_cp_id = target["id"]

    return target


def _exec_python_code(code: str, dry_run: bool = False) -> tuple[str, dict]:
    _ensure_bl_kit_importable()
    if dry_run:
        return "[DRY RUN] Code validated without modifying Blender scene.", bl_kit.get_scene_snapshot(_revision)

    buf = io.StringIO()
    ns = {
        "__name__": "__main__",
        "bpy": bpy,
        "bl_kit": bl_kit,
    }
    with contextlib.redirect_stdout(buf):
        exec(compile(code, "<blender_ai_deck>", "exec"), ns, ns)

    bpy.context.view_layer.update()
    return buf.getvalue().strip(), bl_kit.get_scene_snapshot(_revision)


def _handle_request(req: dict) -> dict:
    global _revision, _active_scope
    action = req.get("action", "")
    payload = req.get("payload") or {}

    if action == "ping":
        return {"ok": True, "result": {"pong": True, "blenderVersion": ".".join(map(str, bpy.app.version))}}

    if action == "get_scene":
        return {"ok": True, "result": {"snapshot": bl_kit.get_scene_snapshot(_revision)}}

    if action == "set_scope":
        _active_scope = payload.get("config") or _active_scope
        digest = _build_scoped_digest()
        return {"ok": True, "result": {"digest": digest, "snapshot": bl_kit.get_scene_snapshot(_revision)}}

    if action == "get_digest":
        mode_override = payload.get("scope")
        cols_override = payload.get("cols")
        mats = payload.get("mats", _active_scope.get("includeMaterials", True))
        dims = payload.get("dims", _active_scope.get("includeDimensions", True))
        if mode_override and mode_override != "active":
            digest = bl_kit.scene_digest(scope=mode_override, cols=cols_override, mats=mats, dims=dims)
        else:
            digest = _build_scoped_digest(mats=mats, dims=dims)
        return {"ok": True, "result": {"digest": digest, "revision": _revision}}

    if action in ("run_kit", "run_macro"):
        dry_run = bool(payload.get("dryRun", False))
        auto_cp = bool(payload.get("autoCheckpoint", True))
        strategy = str(payload.get("strategy", "blender_undo_ram"))
        code = str(payload.get("code", "")).strip()
        name = str(payload.get("name", action))

        if payload.get("testError"):
            raise RuntimeError("Simulated test error from Blender AI Deck Addon")

        if not code:
            code = "print('Blender AI Deck heartbeat OK')"

        if auto_cp and not dry_run:
            _create_checkpoint(f"Auto before {name}", source="auto", strategy=strategy)

        stdout_text, snap = _exec_python_code(code, dry_run=dry_run)
        _revision += 1
        snap["revision"] = _revision
        return {
            "ok": True,
            "result": {
                "summary": f"{name}: OK" + (f" ({stdout_text[:60]})" if stdout_text else ""),
                "stdout": stdout_text,
                "code": code,
                "snapshot": snap,
                "tokensDelta": 0 if action == "run_macro" else 18,
            },
        }

    if action == "create_checkpoint":
        title = str(payload.get("title", "Manual checkpoint"))
        strategy = str(payload.get("strategy", "blender_undo_ram"))
        cp = _create_checkpoint(title, source="manual", strategy=strategy)
        return {"ok": True, "result": {"checkpoint": cp}}

    if action == "rollback":
        cp_id = str(payload.get("checkpointId", "previous"))
        dry_run = bool(payload.get("dryRun", False))
        strategy = str(payload.get("strategy", "blender_undo_ram"))
        cp = _rollback_checkpoint(cp_id, dry_run=dry_run, strategy=strategy)
        return {"ok": True, "result": {"checkpoint": cp, "snapshot": bl_kit.get_scene_snapshot(_revision)}}

    if action == "preview_2x2":
        prev = bl_kit.preview_2x2()
        return {"ok": True, "result": prev}

    return {"ok": False, "error": f"Unknown action: {action}"}


def _poll_socket_timer() -> float | None:
    global _server_sock, _client_conns
    if _server_sock is None:
        return None

    # Accept pending connections
    while True:
        try:
            conn, _ = _server_sock.accept()
            conn.setblocking(False)
            _client_conns.append((conn, b""))
        except BlockingIOError:
            break
        except OSError:
            break

    next_conns: list[tuple[socket.socket, bytes]] = []
    for conn, buf in _client_conns:
        alive = True
        try:
            while True:
                chunk = conn.recv(65536)
                if not chunk:
                    alive = False
                    break
                buf += chunk
        except BlockingIOError:
            pass
        except OSError:
            alive = False

        while b"\n" in buf:
            line, buf = buf.split(b"\n", 1)
            text = line.decode("utf-8", errors="replace").strip()
            if not text:
                continue
            req_id = None
            try:
                req = json.loads(text)
                req_id = req.get("id")
                resp = _handle_request(req)
                if req_id is not None:
                    resp["id"] = req_id
            except Exception as exc:
                resp = {
                    "id": req_id,
                    "ok": False,
                    "error": str(exc),
                    "traceback": traceback.format_exc(),
                }
            try:
                conn.sendall((json.dumps(resp) + "\n").encode("utf-8"))
            except OSError:
                alive = False
                break

        if alive:
            next_conns.append((conn, buf))
        else:
            try:
                conn.close()
            except OSError:
                pass

    _client_conns = next_conns
    return 0.05


def start_server(port: int = DEFAULT_PORT) -> bool:
    global _server_sock, _timer_registered
    if _server_sock is not None:
        return True
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind((HOST, int(port)))
        sock.listen(8)
        sock.setblocking(False)
        _server_sock = sock
        if not _timer_registered:
            bpy.app.timers.register(_poll_socket_timer, persistent=True)
            _timer_registered = True
        return True
    except OSError as exc:
        print(f"[Blender AI Deck] Failed to bind {HOST}:{port}: {exc}")
        return False


def stop_server() -> None:
    global _server_sock, _client_conns, _timer_registered
    for conn, _ in _client_conns:
        try:
            conn.close()
        except OSError:
            pass
    _client_conns = []
    if _server_sock is not None:
        try:
            _server_sock.close()
        except OSError:
            pass
        _server_sock = None
    if _timer_registered and bpy.app.timers.is_registered(_poll_socket_timer):
        bpy.app.timers.unregister(_poll_socket_timer)
    _timer_registered = False


class AIDECK_OT_toggle_server(bpy.types.Operator):
    bl_idname = "aideck.toggle_server"
    bl_label = "Start / Stop Bridge"

    def execute(self, context):
        if _server_sock is not None:
            stop_server()
            self.report({"INFO"}, "AI Deck TCP server stopped")
        else:
            port = context.scene.aideck_port
            if start_server(port):
                self.report({"INFO"}, f"AI Deck listening on {HOST}:{port}")
            else:
                self.report({"ERROR"}, f"Port {port} unavailable")
        return {"FINISHED"}


class AIDECK_OT_checkpoint(bpy.types.Operator):
    bl_idname = "aideck.checkpoint"
    bl_label = "Checkpoint"

    def execute(self, context):
        cp = _create_checkpoint("N-Panel Manual Checkpoint", source="manual")
        self.report({"INFO"}, f"Saved checkpoint rev #{cp['revision']}")
        return {"FINISHED"}


class AIDECK_OT_undo(bpy.types.Operator):
    bl_idname = "aideck.undo"
    bl_label = "AI Undo"

    def execute(self, context):
        try:
            cp = _rollback_checkpoint("previous")
            self.report({"INFO"}, f"Rolled back to rev #{cp['revision']}")
        except Exception as exc:
            self.report({"WARNING"}, str(exc))
        return {"FINISHED"}


class AIDECK_OT_preview_2x2(bpy.types.Operator):
    bl_idname = "aideck.preview_2x2"
    bl_label = "2x2 Preview"

    def execute(self, context):
        prev = bl_kit.preview_2x2()
        count = len(prev["snapshot"]["objects"])
        self.report({"INFO"}, f"2x2 Preview snapshot ready ({count} objects)")
        return {"FINISHED"}


class AIDECK_PT_panel(bpy.types.Panel):
    bl_label = "AI Deck"
    bl_idname = "AIDECK_PT_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "AI Deck"

    def draw(self, context):
        layout = self.layout
        running = _server_sock is not None

        box = layout.box()
        row = box.row()
        row.label(
            text=f"TCP: {'ONLINE' if running else 'OFFLINE'} ({HOST}:{context.scene.aideck_port})",
            icon="LINKED" if running else "UNLINKED",
        )
        box.prop(context.scene, "aideck_port", text="Port")
        box.operator(
            "aideck.toggle_server",
            text="Stop Server" if running else "Start Server",
            icon="PAUSE" if running else "PLAY",
        )

        layout.separator()
        col_box = layout.box()
        col_box.label(text="Quick Actions", icon="MODIFIER")
        col_box.operator("aideck.checkpoint", icon="BOOKMARKS")
        col_box.operator("aideck.undo", icon="LOOP_BACK")
        col_box.operator("aideck.preview_2x2", icon="RENDER_RESULT")


_CLASSES = (
    AIDECK_OT_toggle_server,
    AIDECK_OT_checkpoint,
    AIDECK_OT_undo,
    AIDECK_OT_preview_2x2,
    AIDECK_PT_panel,
)


def register():
    for cls in _CLASSES:
        bpy.utils.register_class(cls)
    bpy.types.Scene.aideck_port = IntProperty(
        name="TCP Port",
        default=DEFAULT_PORT,
        min=1024,
        max=65535,
    )
    _ensure_bl_kit_importable()
    start_server(DEFAULT_PORT)


def unregister():
    stop_server()
    if hasattr(bpy.types.Scene, "aideck_port"):
        del bpy.types.Scene.aideck_port
    for cls in reversed(_CLASSES):
        bpy.utils.unregister_class(cls)


if __name__ == "__main__":
    register()
