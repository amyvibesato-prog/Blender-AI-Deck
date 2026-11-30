"""Local WebSocket <-> Blender Addon TCP bridge server for Blender AI Deck."""

from __future__ import annotations

import asyncio
import json
import os
import signal
import sys
import time
from datetime import datetime
from typing import Any

import websockets
from websockets.server import WebSocketServerProtocol

WS_HOST = os.environ.get("AI_DECK_WS_HOST", "127.0.0.1")
WS_PORT = int(os.environ.get("AI_DECK_WS_PORT", "8765"))
BLENDER_HOST = os.environ.get("AI_DECK_BLENDER_HOST", "127.0.0.1")
BLENDER_PORT = int(os.environ.get("AI_DECK_BLENDER_PORT", "9878"))

UI_CLIENTS: set[WebSocketServerProtocol] = set()


async def send_to_blender(frame: dict[str, Any], timeout: float = 25.0) -> dict[str, Any]:
    """Send one newline-delimited JSON RPC frame to the Blender Addon TCP socket."""
    try:
        reader, writer = await asyncio.wait_for(
            asyncio.open_connection(BLENDER_HOST, BLENDER_PORT),
            timeout=2.5,
        )
    except (OSError, asyncio.TimeoutError):
        return {
            "id": frame.get("id"),
            "ok": False,
            "error": (
                f"Blender не відповідає на {BLENDER_HOST}:{BLENDER_PORT}. "
                "Запустіть Blender 5.3 та перевірте, що аддон AI Deck увімкнено."
            ),
        }

    try:
        raw = (json.dumps(frame) + "\n").encode("utf-8")
        writer.write(raw)
        await writer.drain()

        line = await asyncio.wait_for(reader.readline(), timeout=timeout)
        if not line:
            return {
                "id": frame.get("id"),
                "ok": False,
                "error": "Blender закрив TCP-з'єднання без відповіді.",
            }
        resp = json.loads(line.decode("utf-8", errors="replace"))
        if "id" not in resp and "id" in frame:
            resp["id"] = frame["id"]
        return resp
    except asyncio.TimeoutError:
        return {
            "id": frame.get("id"),
            "ok": False,
            "error": f"Таймаут очікування відповіді від Blender ({timeout:.0f} с).",
        }
    except Exception as exc:
        return {
            "id": frame.get("id"),
            "ok": False,
            "error": f"Помилка моста: {exc}",
        }
    finally:
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass


async def broadcast_to_ui(message: dict[str, Any], exclude: WebSocketServerProtocol | None = None) -> None:
    """Push live MCP events & scene snapshots to all connected Blender AI Deck windows."""
    if not UI_CLIENTS:
        return
    raw = json.dumps(message)
    dead: list[WebSocketServerProtocol] = []
    for client in list(UI_CLIENTS):
        if client is exclude:
            continue
        try:
            await client.send(raw)
        except Exception:
            dead.append(client)
    for client in dead:
        UI_CLIENTS.discard(client)


def _build_mcp_bridge_event(
    action: str,
    payload: dict[str, Any],
    resp: dict[str, Any],
    duration_ms: int,
) -> dict[str, Any]:
    now_str = datetime.now().strftime("%H:%M:%S")
    created_at = int(time.time() * 1000)
    ok = bool(resp.get("ok"))
    result = resp.get("result") or {}

    if action == "get_digest":
        digest_text = str(result.get("digest", ""))
        tokens = max(1, round(len(digest_text) / 3.7)) if digest_text else 0
        summary = f"MCP get_digest (~{tokens} tok)"
        code = digest_text or "# Empty Scene Digest"
        tokens_delta = tokens
    elif action == "run_kit":
        summary = str(result.get("summary") or payload.get("name") or "MCP run_kit")
        code = str(payload.get("code") or result.get("code") or "# run_kit")
        tokens_delta = int(result.get("tokensDelta") or 18)
    elif action == "rollback":
        cp = result.get("checkpoint") or {}
        summary = f"MCP rollback -> rev #{cp.get('revision', '?')}"
        code = f"# rollback({payload.get('checkpointId', 'previous')})"
        tokens_delta = 0
    elif action == "preview_2x2":
        summary = "MCP preview_2x2 snapshot"
        code = "bl_kit.preview_2x2()"
        tokens_delta = 0
    else:
        summary = f"MCP {action}"
        code = f"# {action}"
        tokens_delta = 0

    event: dict[str, Any] = {
        "id": f"evt_mcp_{created_at}",
        "timestamp": now_str,
        "createdAt": created_at,
        "tool": action if action in ("run_kit", "get_digest", "preview_2x2", "rollback") else "run_kit",
        "summary": summary if ok else f"MCP {action}: Error",
        "status": "ok" if ok else "error",
        "durationMs": max(1, duration_ms),
        "tokensDelta": tokens_delta if ok else 0,
        "dryRun": bool(payload.get("dryRun", False)),
        "code": code,
    }
    if not ok:
        event["errorSummary"] = str(resp.get("error", "Error"))
        if resp.get("traceback"):
            event["traceback"] = str(resp["traceback"])
    if action == "preview_2x2" and isinstance(result.get("snapshot"), dict):
        snap = result["snapshot"]
        event["preview"] = {
            "label": "MCP 2×2 Preview",
            "objectCount": len(snap.get("objects") or []),
            "activeObject": "Scene",
            "renderEngine": "CYCLES",
            "capturedAt": now_str,
            "variant": "wireframe",
            "objectsSnapshot": snap.get("objects") or [],
        }
    return event


async def handle_ws_client(ws: WebSocketServerProtocol) -> None:
    is_mcp_client = False
    try:
        UI_CLIENTS.add(ws)
        async for raw_msg in ws:
            try:
                frame = json.loads(raw_msg)
            except json.JSONDecodeError:
                await ws.send(json.dumps({"ok": False, "error": "Invalid JSON frame"}))
                continue

            if frame.get("source") == "mcp":
                is_mcp_client = True
                UI_CLIENTS.discard(ws)

            action = frame.get("action")
            req_id = frame.get("id")
            payload = frame.get("payload") or {}

            if action == "ping":
                blender_resp = await send_to_blender(frame, timeout=2.0)
                if blender_resp.get("ok"):
                    await ws.send(json.dumps(blender_resp))
                else:
                    await ws.send(
                        json.dumps(
                            {
                                "id": req_id,
                                "ok": True,
                                "result": {"pong": True, "blenderOnline": False},
                            }
                        )
                    )
                continue

            t0 = time.perf_counter()
            resp = await send_to_blender(frame, timeout=30.0)
            elapsed_ms = int((time.perf_counter() - t0) * 1000)
            await ws.send(json.dumps(resp))

            if is_mcp_client and action in ("get_digest", "run_kit", "preview_2x2", "rollback"):
                result = resp.get("result") or {}
                push_msg: dict[str, Any] = {
                    "type": "mcp_event",
                    "event": _build_mcp_bridge_event(str(action), payload, resp, elapsed_ms),
                }
                if isinstance(result.get("snapshot"), dict):
                    push_msg["snapshot"] = result["snapshot"]
                if isinstance(result.get("checkpoint"), dict):
                    push_msg["checkpoint"] = result["checkpoint"]
                await broadcast_to_ui(push_msg, exclude=ws)
    finally:
        UI_CLIENTS.discard(ws)


async def main() -> None:
    print(
        f"[Blender AI Deck Bridge] ws://{WS_HOST}:{WS_PORT} <-> Blender TCP {BLENDER_HOST}:{BLENDER_PORT}",
        flush=True,
    )
    stop_event = asyncio.Event()

    def _stop(*_args: Any) -> None:
        stop_event.set()

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            signal.signal(sig, _stop)
        except (ValueError, OSError):
            pass

    async with websockets.serve(handle_ws_client, WS_HOST, WS_PORT):
        await stop_event.wait()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        sys.exit(0)
