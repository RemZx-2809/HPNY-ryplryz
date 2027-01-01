import json
import mimetypes
import os
import sys
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote

ROOT_DIR = Path(__file__).resolve().parent
PORTRAITS_DIR = ROOT_DIR / "portraits"
MANIFEST_PATH = PORTRAITS_DIR / "portraits.json"
DEFAULT_PORT = int(os.environ.get("PORT", "3000"))
SHOULD_OPEN_BROWSER = "--open" in sys.argv[1:]
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif"}
SAMPLE_FILENAME = "sample-portrait.jpg"


def ensure_portraits_dir() -> None:
    PORTRAITS_DIR.mkdir(parents=True, exist_ok=True)


def list_portraits() -> dict:
    ensure_portraits_dir()
    files = sorted(
        (
            p.name
            for p in PORTRAITS_DIR.iterdir()
            if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
        ),
        key=str.casefold,
    )
    user_files = [name for name in files if name != SAMPLE_FILENAME]
    active_files = user_files if user_files else files
    payload = {
        "hasUserPortraits": len(user_files) > 0,
        "portraits": [
            {
                "name": name,
                "url": f"./portraits/{quote(name)}",
                "isSample": name == SAMPLE_FILENAME,
            }
            for name in active_files
        ],
    }
    sync_manifest_file(payload)
    return payload


def sync_manifest_file(payload: dict) -> None:
    try:
        next_json = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
        prev_json = MANIFEST_PATH.read_text(encoding="utf-8") if MANIFEST_PATH.exists() else ""
        if prev_json != next_json:
            MANIFEST_PATH.write_text(next_json, encoding="utf-8")
    except OSError:
        pass


class PortraitRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def end_headers(self):
        req_path = unquote(self.path.split("?", 1)[0])
        if req_path.startswith("/portraits/") or req_path == "/api/portraits":
            self.send_header("Cache-Control", "no-store")
        else:
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        req_path = self.path.split("?", 1)[0]
        if req_path == "/api/portraits":
            payload = json.dumps(list_portraits(), ensure_ascii=False, indent=2).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        super().do_GET()

    def guess_type(self, path: str) -> str:
        guessed, _ = mimetypes.guess_type(path)
        if path.endswith((".js", ".mjs")):
            return "application/javascript; charset=utf-8"
        if path.endswith(".css"):
            return "text/css; charset=utf-8"
        if path.endswith(".html"):
            return "text/html; charset=utf-8"
        return guessed or "application/octet-stream"


def main() -> None:
    ensure_portraits_dir()
    port = DEFAULT_PORT
    server = None
    for offset in range(10):
        try:
            server = ThreadingHTTPServer(("127.0.0.1", port + offset), PortraitRequestHandler)
            port += offset
            break
        except OSError:
            continue

    if server is None:
        print("Failed to bind an available localhost port.", file=sys.stderr)
        sys.exit(1)

    info = list_portraits()
    print(f"\n  Serving Happy New Year Text-Particle Portrait at http://localhost:{port}")
    print(f"  Portraits folder: {PORTRAITS_DIR}")
    print(f"  Images detected: {len(info['portraits'])}\n")

    if SHOULD_OPEN_BROWSER:
        webbrowser.open(f"http://localhost:{port}")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
        server.server_close()


if __name__ == "__main__":
    main()
