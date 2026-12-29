"""Start the built viewer on this computer using only the Python standard library."""

import argparse
import hashlib
import json
import stat
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread


FILES = {
    "index.html": "text/html",
    "viewer.html": "text/html",
    "viewer.css": "text/css",
    "style.css": "text/css",
    "app.js": "text/javascript",
    "viewer.js": "text/javascript",
    "mannequin.bin": "application/octet-stream",
    "example.zip": "application/zip",
    "vendor/geist-latin.woff2": "font/woff2",
    "vendor/geist-mono-latin.woff2": "font/woff2",
    "vendor/LICENSE": "text/plain",
    "vendor/Geist-OFL.txt": "text/plain",
    "vendor/reader/dicom-parser.LICENSE.txt": "text/plain",
    "vendor/reader/zip.js.LICENSE.txt": "text/plain",
}


def check_path(path, kind):
    info = path.lstat()
    # Also reject Windows junctions, which can redirect an entire directory.
    if not kind(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise ValueError("Unexpected file type")
    if not info.st_mode & 0o444:
        raise ValueError("Unreadable file")


def load_files(root):
    for folder in (root, root / "vendor", root / "vendor/reader"):
        check_path(folder, stat.S_ISDIR)
    manifest = root / "checksums.json"
    check_path(manifest, stat.S_ISREG)
    hashes = json.loads(manifest.read_text(encoding="utf-8"))
    if not isinstance(hashes, dict) or hashes.keys() != FILES.keys():
        raise ValueError("Unexpected build contents")

    # Read once. Requests never turn into paths or reopen files on disk.
    assets = {}
    for name, mime in FILES.items():
        path = root / name
        check_path(path, stat.S_ISREG)
        data = path.read_bytes()
        if not data or hashlib.sha256(data).hexdigest() != hashes[name]:
            raise ValueError("Invalid asset")
        assets["/" + name] = (mime, data)
    assets["/"] = assets["/index.html"]
    return assets


class Viewer(BaseHTTPRequestHandler):
    timeout = 10

    def handle(self):
        try:
            super().handle()
        except ConnectionError:
            # Closing the browser mid-request should not print a traceback.
            return

    def log_message(self, *args):
        # Never record request paths, headers or browser details.
        return

    def send_error(self, code, message=None, explain=None):
        # Do not echo the original request in an error page.
        self.close_connection = True
        self.send_response_only(code)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        if self.headers.get_all("Host") != [self.server.host]:
            return self.send_error(400)
        # Match the exact target before http.server collapses leading slashes.
        target = self.requestline.split()[1]
        if target not in self.server.assets:
            return self.send_error(404)
        mime, data = self.server.assets[target]
        self.send_response_only(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        if self.command == "GET":
            self.wfile.write(data)

    do_HEAD = do_GET


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--no-browser", action="store_true", help="Print the address without opening it")
    args = parser.parse_args()
    try:
        assets = load_files(Path(__file__).resolve().with_name("dist"))
    except (OSError, ValueError):
        raise SystemExit("Viewer files are missing, unreadable or damaged. Rebuild the viewer and try again.")

    try:
        server = ThreadingHTTPServer(("127.0.0.1", 0), Viewer)
    except OSError:
        raise SystemExit("Could not start the viewer. Check permission to run a local server.")
    with server:
        server.assets = assets
        server.host = "127.0.0.1:" + str(server.server_port)
        url = "http://" + server.host + "/"
        print("Open " + url, flush=True)
        print("Press Ctrl+C to stop the viewer.", flush=True)
        if not args.no_browser:
            Thread(target=webbrowser.open, args=(url,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("Viewer stopped.")


if __name__ == "__main__":
    main()
