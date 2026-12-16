"""Arranca Rodillo 3D y lo publica con un enlace https temporal (Cloudflare) para abrirlo en la tablet o el móvil."""
import glob
import http.server
import os
import re
import shutil
import subprocess
import sys
import threading
import urllib.parse
import webbrowser

PORT = 8642
HERE = os.path.dirname(os.path.abspath(__file__))


def find_cloudflared():
    path = shutil.which("cloudflared")
    if path:
        return path
    base = os.environ.get("LOCALAPPDATA", "")
    patterns = [
        os.path.join(base, "Microsoft", "WinGet", "Links", "cloudflared.exe"),
        os.path.join(base, "Microsoft", "WinGet", "Packages", "Cloudflare.cloudflared*", "**", "cloudflared*.exe"),
        r"C:\Program Files\cloudflared\cloudflared.exe",
        r"C:\Program Files (x86)\cloudflared\cloudflared.exe",
    ]
    for p in patterns:
        hits = glob.glob(p, recursive=True)
        if hits:
            return hits[0]
    return None


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=HERE, **kw)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


def main():
    cf = find_cloudflared()
    if not cf:
        print("No encuentro cloudflared. Instálalo con:  winget install --id Cloudflare.cloudflared")
        input("Pulsa Enter para salir...")
        sys.exit(1)

    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), QuietHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    print(f"Rodillo 3D en este PC: http://localhost:{PORT}/")
    print("Creando enlace para la tablet (unos segundos)...")

    proc = subprocess.Popen(
        [cf, "tunnel", "--no-autoupdate", "--url", f"http://localhost:{PORT}"],
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace",
    )
    url = None
    for line in proc.stdout:
        m = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", line)
        if m and not url:
            url = m.group(0)
            print()
            print("=" * 60)
            print("  ENLACE PARA LA TABLET / MÓVIL:")
            print("  " + url)
            print("=" * 60)
            print("Deja esta ventana abierta mientras pedaleas. Ciérrala para terminar.")
            with open(os.path.join(HERE, "enlace-tablet.txt"), "w", encoding="utf-8") as f:
                f.write(url + "\n")
            webbrowser.open(f"http://localhost:{PORT}/qr.html?u=" + urllib.parse.quote(url, safe=""))
    proc.wait()


if __name__ == "__main__":
    main()
