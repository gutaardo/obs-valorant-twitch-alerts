"""GutaCrew // Valorant OBS Alerts — Aplicación de escritorio para Windows.

Arranca automáticamente el servidor Node.js (server.js) en segundo plano y abre
el Dashboard de alertas/overlay en una ventana nativa (Edge WebView2) con icono
en la bandeja del sistema para minimizar sin cortar los overlays de OBS.
"""
import atexit
import json
import os
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser

import pystray
import webview
from PIL import Image, ImageDraw, ImageFont

NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def find_project_root() -> str:
    base = (
        os.path.dirname(sys.executable)
        if getattr(sys, "frozen", False)
        else os.path.dirname(os.path.abspath(__file__))
    )
    for cand in (base, os.path.dirname(base)):
        if os.path.isfile(os.path.join(cand, "server.js")):
            return cand
    return base


def read_port(root_dir: str) -> int:
    cfg_path = os.path.join(root_dir, "config.json")
    try:
        with open(cfg_path, "r", encoding="utf-8") as f:
            return int(json.load(f).get("port", 3344))
    except Exception:
        return 3344


def is_server_up(port: int) -> bool:
    try:
        with NO_PROXY_OPENER.open(f"http://127.0.0.1:{port}/api/state", timeout=1.2) as resp:
            return resp.status == 200
    except Exception:
        return False


def post_api(port: int, path: str, payload: dict | None = None):
    def _worker():
        try:
            data = json.dumps(payload or {}).encode("utf-8")
            req = urllib.request.Request(
                f"http://127.0.0.1:{port}{path}",
                data=data,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with NO_PROXY_OPENER.open(req, timeout=4):
                pass
        except Exception:
            pass

    threading.Thread(target=_worker, daemon=True).start()


def create_valorant_icon(size: int = 256) -> Image.Image:
    """Genera el icono táctico Valorant/GutaCrew (negro, borde rojo Valorant, 'VA')."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    pad = max(2, size // 16)
    radius = max(4, size // 5)

    draw.rounded_rectangle(
        [pad, pad, size - pad, size - pad],
        radius=radius,
        fill=(10, 12, 18, 255),
        outline=(255, 70, 85, 255),
        width=max(2, size // 22),
    )

    dot_r = max(2, size // 12)
    cx, cy = size - pad - dot_r * 2, size - pad - dot_r * 2
    draw.ellipse([cx - dot_r, cy - dot_r, cx + dot_r, cy + dot_r], fill=(16, 185, 129, 255))

    font = None
    for font_name in ("seguisb.ttf", "arialbd.ttf", "consolab.ttf"):
        try:
            font = ImageFont.truetype(font_name, int(size * 0.39))
            break
        except OSError:
            continue
    if font is None:
        font = ImageFont.load_default()

    bbox = draw.textbbox((0, 0), "VA", font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = (size - tw) / 2 - bbox[0]
    ty = (size - th) / 2 - bbox[1] - size * 0.03
    draw.text((tx, ty), "VA", fill=(244, 246, 251, 255), font=font)
    return img


def export_ico(out_path: str):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    img = create_valorant_icon(256)
    img.save(out_path, format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])


def main():
    if "--export-icon" in sys.argv:
        ico_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "icon.ico")
        export_ico(ico_path)
        print(f"Icono generado en {ico_path}")
        return

    root_dir = find_project_root()
    port = read_port(root_dir)
    dashboard_url = f"http://127.0.0.1:{port}/dashboard"

    node_proc = None
    already_running = is_server_up(port)

    if not already_running:
        server_js = os.path.join(root_dir, "server.js")
        if not os.path.isfile(server_js):
            raise FileNotFoundError(f"No se encontró server.js en {root_dir}")
        log_file = open(os.path.join(root_dir, "server.log"), "a", encoding="utf-8")
        creationflags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
        node_proc = subprocess.Popen(
            ["node", server_js],
            cwd=root_dir,
            stdout=log_file,
            stderr=log_file,
            creationflags=creationflags,
        )
        for _ in range(40):
            if is_server_up(port):
                break
            if node_proc.poll() is not None:
                break
            time.sleep(0.2)

    def stop_server():
        nonlocal node_proc
        if node_proc is not None and node_proc.poll() is None:
            try:
                node_proc.terminate()
                node_proc.wait(timeout=3)
            except Exception:
                try:
                    node_proc.kill()
                except Exception:
                    pass
        node_proc = None

    atexit.register(stop_server)

    quitting = {"value": False}
    tray_holder = {"icon": None}
    window_holder = {"win": None}

    class DesktopApi:
        def minimize_to_tray(self):
            win = window_holder["win"]
            if win is not None:
                try:
                    win.hide()
                    return True
                except Exception:
                    return False
            return False

    window = webview.create_window(
        "GutaCrew // Valorant OBS Alerts",
        dashboard_url,
        width=1120,
        height=820,
        min_size=(820, 620),
        background_color="#07090d",
        js_api=DesktopApi(),
    )
    window_holder["win"] = window

    def show_window(_icon=None, _item=None):
        try:
            window.show()
            window.restore()
        except Exception:
            pass

    def quit_app(_icon=None, _item=None):
        quitting["value"] = True
        if tray_holder["icon"]:
            try:
                tray_holder["icon"].stop()
            except Exception:
                pass
        stop_server()
        try:
            window.destroy()
        except Exception:
            pass

    def on_closing():
        if quitting["value"] or already_running:
            return True
        window.hide()
        return False

    window.events.closing += on_closing

    def run_tray():
        menu = pystray.Menu(
            pystray.MenuItem("Abrir Dashboard", show_window, default=True),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Probar Alerta: Derrota (-RR)", lambda: post_api(port, "/api/test-alert", {"type": "loss"})),
            pystray.MenuItem("Probar Alerta: Victoria (+RR)", lambda: post_api(port, "/api/test-alert", {"type": "win"})),
            pystray.MenuItem("Refrescar datos ahora", lambda: post_api(port, "/api/refresh")),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Abrir en navegador", lambda: webbrowser.open(dashboard_url)),
            pystray.MenuItem("Salir (detener servidor)", quit_app),
        )
        icon = pystray.Icon(
            "gutacrew_valorant_alerts",
            create_valorant_icon(64),
            "GutaCrew Valorant OBS Alerts",
            menu,
        )
        tray_holder["icon"] = icon
        icon.run()

    if not already_running:
        threading.Thread(target=run_tray, daemon=True).start()

    webview.start(gui="edgechromium")
    quit_app()


if __name__ == "__main__":
    try:
        main()
    except Exception:
        import traceback
        log_dir = (
            os.path.dirname(sys.executable)
            if getattr(sys, "frozen", False)
            else os.path.dirname(os.path.abspath(__file__))
        )
        with open(os.path.join(log_dir, "crash.log"), "w", encoding="utf-8") as f:
            traceback.print_exc(file=f)
        raise
