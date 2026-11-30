"""Lightweight MCP server for Blender AI Deck (stdio transport for Antigravity)."""

from __future__ import annotations

import asyncio
import json
import os
import time
from typing import Any

import websockets
from mcp.server.mcpserver import MCPServer

WS_URL = os.environ.get("AI_DECK_WS_URL", "ws://127.0.0.1:8765")
BLENDER_HOST = os.environ.get("AI_DECK_BLENDER_HOST", "127.0.0.1")
BLENDER_PORT = int(os.environ.get("AI_DECK_BLENDER_PORT", "9878"))

mcp = MCPServer(
    "blender-ai-deck",
    instructions=(
        "Compact token-optimized Blender 4.2+/5.x control via Blender AI Deck. "
        "Prefer `from blender_mcp import bl_kit` helpers (`add_mesh`, `make_mat`, "
        "`bevel_smooth`, `setup_three_point`, `set_cam`, `clear_col`) over verbose raw bpy."
    ),
)


async def _send_via_bridge_or_tcp(
    action: str,
    payload: dict[str, Any] | None = None,
    timeout: float = 25.0,
) -> dict[str, Any]:
    req_id = f"mcp_{int(time.time() * 1000)}"
    frame = {
        "id": req_id,
        "source": "mcp",
        "action": action,
        "payload": payload or {},
    }

    # Primary path: go through bridge_server.py so Blender AI Deck UI updates live
    try:
        async with websockets.connect(WS_URL, open_timeout=1.5) as ws:
            await ws.send(json.dumps(frame))
            raw = await asyncio.wait_for(ws.recv(), timeout=timeout)
            resp = json.loads(raw)
            if not resp.get("ok"):
                err = resp.get("error", "Unknown Blender execution error")
                tb = resp.get("traceback", "")
                raise RuntimeError(f"{err}\n{tb}".strip())
            return resp.get("result") or {}
    except RuntimeError:
        raise
    except Exception:
        # Fallback if Blender AI Deck / bridge_server.py is not running: direct TCP to Blender
        pass

    try:
        reader, writer = await asyncio.wait_for(
            asyncio.open_connection(BLENDER_HOST, BLENDER_PORT),
            timeout=3.0,
        )
    except (OSError, asyncio.TimeoutError) as exc:
        raise RuntimeError(
            f"Blender AI Deck addon is not reachable at {BLENDER_HOST}:{BLENDER_PORT}. "
            "Open Blender 5.3 and ensure the AI Deck addon is enabled."
        ) from exc

    try:
        writer.write((json.dumps(frame) + "\n").encode("utf-8"))
        await writer.drain()
        line = await asyncio.wait_for(reader.readline(), timeout=timeout)
        if not line:
            raise RuntimeError("Blender closed the TCP connection without a response.")
        resp = json.loads(line.decode("utf-8", errors="replace"))
        if not resp.get("ok"):
            err = resp.get("error", "Unknown Blender execution error")
            tb = resp.get("traceback", "")
            raise RuntimeError(f"{err}\n{tb}".strip())
        return resp.get("result") or {}
    finally:
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass


@mcp.tool()
async def get_digest(
    scope: str = "active",
    cols: list[str] | None = None,
    mats: bool = True,
    dims: bool = True,
) -> str:
    """Return compact Scene Digest (1 line/object) respecting the user's Scope in Blender AI Deck."""
    res = await _send_via_bridge_or_tcp(
        "get_digest",
        {"scope": scope, "cols": cols, "mats": mats, "dims": dims},
    )
    return str(res.get("digest", ""))


@mcp.tool()
async def run_kit(
    code: str,
    summary: str = "AI step",
    dry_run: bool = False,
) -> str:
    """Execute concise Python/bl_kit code in Blender with automatic pre-step checkpoint."""
    res = await _send_via_bridge_or_tcp(
        "run_kit",
        {
            "code": code,
            "name": summary,
            "dryRun": dry_run,
            "autoCheckpoint": True,
            "strategy": "blender_undo_ram",
        },
        timeout=30.0,
    )
    snap = res.get("snapshot") or {}
    objs = snap.get("objects") or []
    out = res.get("stdout") or ""
    msg = f"{res.get('summary', 'OK')} | objects={len(objs)} | rev={snap.get('revision', '?')}"
    if out:
        msg += f"\nstdout: {out}"
    return msg


@mcp.tool()
async def preview_2x2() -> str:
    """Capture current scene snapshot summary (objects, locations, dimensions, active selection)."""
    res = await _send_via_bridge_or_tcp("preview_2x2", {})
    snap = res.get("snapshot") or {}
    return json.dumps(snap, ensure_ascii=False, indent=2)


@mcp.tool()
async def rollback(checkpoint_id: str = "previous") -> str:
    """Rollback Blender scene to the previous or specified AI checkpoint (AI Undo)."""
    res = await _send_via_bridge_or_tcp(
        "rollback",
        {"checkpointId": checkpoint_id, "dryRun": False, "strategy": "blender_undo_ram"},
    )
    cp = res.get("checkpoint") or {}
    return f"Rolled back to rev #{cp.get('revision', '?')} ({cp.get('title', checkpoint_id)})"


if __name__ == "__main__":
    mcp.run(transport="stdio")
