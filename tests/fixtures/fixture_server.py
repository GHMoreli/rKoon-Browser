#!/usr/bin/env python3
"""Local HTTP test fixture server for rKoon & DarKoon black-box acceptance tests."""

import argparse
import functools
import http.server
import json
import os
import socketserver
import threading

SITE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "site")


class _FixtureHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass  # Keep test output clean

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/health":
            body = b'{"ok":true}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if path == "/ip":
            body = json.dumps({"ip": "127.0.0.1", "origin": "127.0.0.1"}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if path == "/downloads/sample.exe":
            # Minimal harmless MZ stub bytes for download-guard verification (never executed)
            body = b"MZ" + b"\x00" * 126 + b"RKOON_TEST_EXE_FIXTURE"
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Disposition", 'attachment; filename="sample.exe"')
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if path == "/downloads/readme.txt":
            body = b"rKoon harmless text download fixture.\n"
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Disposition", 'attachment; filename="readme.txt"')
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        return super().do_GET()


class _ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class FixtureServer:
    def __init__(self, host="127.0.0.1", port=0):
        handler = functools.partial(_FixtureHandler, directory=SITE_DIR)
        self._server = _ThreadedHTTPServer((host, port), handler)
        self.host = host
        self.port = self._server.server_address[1]
        self.base_url = f"http://{self.host}:{self.port}"
        self._thread = None

    def start(self):
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()
        return self

    def stop(self):
        self._server.shutdown()
        self._server.server_close()
        if self._thread:
            self._thread.join(timeout=3)

    def __enter__(self):
        return self.start()

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.stop()


def main():
    ap = argparse.ArgumentParser(description="Run local rKoon test fixture HTTP server")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=18080)
    args = ap.parse_args()
    srv = FixtureServer(args.host, args.port).start()
    print(f"Fixture server listening at {srv.base_url}", flush=True)
    try:
        threading.Event().wait()
    except KeyboardInterrupt:
        srv.stop()


if __name__ == "__main__":
    main()
