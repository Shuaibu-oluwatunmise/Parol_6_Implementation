"""Drive a headless Edge/Chrome against the HMI over the DevTools protocol.

Usage (from hmi/, with the venv):
  .venv/Scripts/python tools/browse.py --url http://127.0.0.1:8765/ --wait 6 \
      --eval "document.title" --eval "window.__hmi.viewer.armModel.joints.length" \
      --shot out.png

Each --eval expression is awaited (async) and printed as JSON. Needs the
`websockets` package (installed with the server's dev extras).
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import json
import os
import subprocess
import sys
import time
import urllib.request

import websockets

BROWSERS = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
]


def find_browser() -> str:
    for b in BROWSERS:
        if os.path.exists(b):
            return b
    raise SystemExit("no Chromium-based browser found")


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8765/")
    ap.add_argument("--wait", type=float, default=5.0, help="seconds to let the page settle")
    ap.add_argument("--eval", action="append", default=[], help="JS expression (awaited)")
    ap.add_argument("--shot", help="PNG path for a screenshot at the end")
    ap.add_argument("--size", default="1280x800")
    ap.add_argument("--port", type=int, default=9333)
    ap.add_argument("--console", action="store_true", help="print console messages")
    args = ap.parse_args()
    w, h = (int(v) for v in args.size.split("x"))

    proc = subprocess.Popen(
        [
            find_browser(),
            "--headless=new",
            "--disable-gpu",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
            f"--remote-debugging-port={args.port}",
            f"--window-size={w},{h}",
            "--hide-scrollbars",
            "--no-first-run",
            "--user-data-dir=" + os.path.join(os.environ.get("TEMP", "/tmp"), "hmi-browse-profile"),
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        ws_url = None
        for _ in range(50):
            try:
                targets = json.load(urllib.request.urlopen(f"http://127.0.0.1:{args.port}/json"))
                pages = [t for t in targets if t.get("type") == "page"]
                if pages:
                    ws_url = pages[0]["webSocketDebuggerUrl"]
                    break
            except Exception:
                pass
            time.sleep(0.2)
        if not ws_url:
            raise SystemExit("browser did not expose a page target")
        async with websockets.connect(ws_url, max_size=50_000_000) as ws:
            mid = 0

            async def send(method: str, **params):
                nonlocal mid
                mid += 1
                await ws.send(json.dumps({"id": mid, "method": method, "params": params}))
                while True:
                    msg = json.loads(await ws.recv())
                    if msg.get("id") == mid:
                        return msg.get("result", msg)
                    if args.console and msg.get("method") == "Runtime.consoleAPICalled":
                        vals = [a.get("value", a.get("description")) for a in msg["params"]["args"]]
                        print("console:", *vals)

            await send("Runtime.enable")
            await send("Page.enable")
            await send("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=1, mobile=False)
            await send("Page.navigate", url=args.url)
            await asyncio.sleep(args.wait)
            for expr in args.eval:
                r = await send(
                    "Runtime.evaluate",
                    expression=f"(async () => ({expr}))()",
                    awaitPromise=True,
                    returnByValue=True,
                )
                res = r.get("result", {})
                if "exceptionDetails" in r:
                    print(f"{expr!r} -> EXCEPTION {r['exceptionDetails'].get('text')} {res.get('description')}")
                else:
                    print(f"{expr!r} ->", json.dumps(res.get("value"), default=str)[:4000])
            if args.shot:
                r = await send("Page.captureScreenshot", format="png")
                with open(args.shot, "wb") as fh:
                    fh.write(base64.b64decode(r["data"]))
                print("screenshot:", args.shot)
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    asyncio.run(main())
