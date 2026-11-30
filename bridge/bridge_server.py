"""Local WebSocket <-> Blender Addon TCP bridge server for Blender AI Deck."""

from __future__ import annotations

import asyncio
import json
import os
import signal
import sys
from typing import Any

import websockets
from websockets.server import WebSocketServerProtocol

WS_HOST = os.environ.get("AI_DECK_WS_HOST", "127.0.0.1")
WS_PORT = int(os.environ.get("AI_DECK_WS_PORT", "8765"))
BLENDER_HOST = os.environ.get("AI_DECK_BLENDER_HOST", "127.0.0.1")
BLENDER_PORT = int(os.environ.get("AI_DECK_BLENDER_PORT", "9878"))


async def send_to_blender(frame: dict[str, Any], timeout: float = 15.0) -> dict[str, Any]:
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


async def handle_ws_client(ws: WebSocketServerProtocol) -> None:
    async for raw_msg in ws:
        try:
            frame = json.loads(raw_msg)
        except json.JSONDecodeError:
            await ws.send(json.dumps({"ok": False, "error": "Invalid JSON frame"}))
            continue

        action = frame.get("action")
        req_id = frame.get("id")

        if action == "ping":
            # Measure bridge responsiveness and report whether Blender is online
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

        resp = await send_to_blender(frame, timeout=20.0)
        await ws.send(json.dumps(resp))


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
