"""Exercise the launcher with a temporary build containing only invented bytes."""

import hashlib
import http.client
import json
import os
from pathlib import Path
import runpy
import shutil
import signal
import socket
import struct
import subprocess
import sys
import tempfile
import unittest
from urllib.parse import urlsplit


SCRIPT = Path(__file__).resolve().parents[1] / "start.py"
FILES = runpy.run_path(str(SCRIPT))["FILES"]


class LauncherTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.dist = self.root / "dist"
        script = shutil.copyfile(SCRIPT, self.root / "start.py")
        self.command = [sys.executable, "-B", str(script), "--no-browser"]
        self.hashes = {}
        for name in FILES:
            path = self.dist / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(name.encode())
            self.hashes[name] = hashlib.sha256(name.encode()).hexdigest()
        self.manifest = self.dist / "checksums.json"
        self.manifest.write_text(json.dumps(self.hashes))

    def check_rejected(self):
        result = subprocess.run(self.command, capture_output=True, timeout=5, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, "")
        self.assertIn("Rebuild", result.stderr)
        self.assertNotIn(str(self.root), result.stderr)

    def test_bad_manifest(self):
        for data in ("", "{", "null", "[]", "{}", json.dumps({**self.hashes, "../extra": ""})):
            self.manifest.write_text(data)
            self.check_rejected()
        self.manifest.unlink()
        self.check_rejected()

    def test_corrupt_empty_or_missing_asset(self):
        asset = self.dist / "example.zip"
        asset.write_bytes(b"changed")
        self.check_rejected()
        asset.write_bytes(b"")
        self.hashes["example.zip"] = hashlib.sha256(b"").hexdigest()
        self.manifest.write_text(json.dumps(self.hashes))
        self.check_rejected()
        asset.unlink()
        self.check_rejected()

    @unittest.skipIf(os.name == "nt", "Windows chmod cannot deny reads")
    def test_unreadable(self):
        for path in (self.manifest, self.dist / "viewer.js"):
            path.chmod(0)
            try:
                self.check_rejected()
            finally:
                path.chmod(0o600)

    def test_symbolic_links(self):
        for path in (self.manifest, self.dist / "viewer.js", self.dist / "vendor/reader", self.dist):
            moved = path.rename(self.root / ("linked-" + path.name))
            try:
                path.symlink_to(moved, target_is_directory=moved.is_dir())
            except OSError:
                if os.name == "nt":
                    self.skipTest("Symlink creation unavailable on this Windows account")
                raise
            self.check_rejected()
            path.unlink()
            moved.rename(path)

    def test_serve_and_stop(self):
        (self.dist / "extra").write_bytes(b"excluded")
        process = subprocess.Popen(self.command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        try:
            line = process.stdout.readline()
            self.assertTrue(line.startswith("Open "), line)
            address = urlsplit(line.split()[1])
            self.assertEqual(address.hostname, "127.0.0.1")
            self.assertGreater(address.port, 0)

            # Simulate closing a tab in the middle of a request.
            with socket.create_connection((address.hostname, address.port), timeout=3) as conn:
                conn.sendall(b"GET / HTTP/1.1\r\n")
                linger = struct.pack("HH" if os.name == "nt" else "ii", 1, 0)
                conn.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, linger)

            def request(target, status, method="GET", hosts=(address.netloc,)):
                conn = http.client.HTTPConnection(address.hostname, address.port, timeout=3)
                try:
                    conn.putrequest(method, target, skip_host=True)
                    for host in hosts:
                        conn.putheader("Host", host)
                    conn.endheaders()
                    response = conn.getresponse()
                    self.assertEqual(response.status, status, target)
                    self.assertIsNone(response.getheader("Access-Control-Allow-Origin"))
                    body = response.read()
                    if status != 200 or method == "HEAD":
                        self.assertEqual(body, b"")
                    else:
                        self.assertEqual(response.getheader("Cache-Control"), "no-store")
                        self.assertEqual(body, (target[1:] or "index.html").encode())
                finally:
                    conn.close()

            # A file changed after launch must never replace a verified asset.
            (self.dist / "index.html").write_bytes(b"changed")
            request("/", 200)
            request("/", 200, "HEAD")
            for name in FILES:
                request("/" + name, 200)
            for path in ("/extra", "/vendor/", "/checksums.json", "/../start.py",
                         "/%2e%2e/start.py", "//index.html", "/?marker", "/vendor/../index.html"):
                request(path, 404)
            for hosts in ((), ("example.invalid",), (address.netloc, address.netloc)):
                request("/", 400, hosts=hosts)
            for method in ("POST", "PUT", "DELETE", "OPTIONS"):
                request("/", 501, method)
        finally:
            if os.name == "nt":
                process.terminate()
            else:
                process.send_signal(signal.SIGINT)
            output, _ = process.communicate(timeout=5)
        self.assertNotIn("marker", output)
        self.assertNotIn("example.invalid", output)
        self.assertNotIn("Traceback", output)
        if os.name != "nt":
            self.assertEqual(process.returncode, 0, output)
            self.assertIn("Viewer stopped.", output)
        with self.assertRaises(OSError):
            http.client.HTTPConnection(address.hostname, address.port, timeout=2).connect()


if __name__ == "__main__":
    unittest.main()
