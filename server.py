#!/usr/bin/env python3
"""
Project MedSupply — Zero-Bloat Local & Cloud Run Server
Serves the application using Python 3 standard library, supporting both local
http://localhost:8000 and Google Cloud Run (0.0.0.0:$PORT).
"""

from __future__ import annotations

import functools
import http.server
import os
import socketserver
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
HOST = os.environ.get("HOST", "0.0.0.0")
PORT = int(os.environ.get("PORT", 8000))


class MedSupplyHandler(http.server.SimpleHTTPRequestHandler):
    """Static handler with explicit PWA MIME types and no-store on live JSON/SW."""

    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".webmanifest": "application/manifest+json",
        ".svg": "image/svg+xml",
        ".js": "application/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".csv": "text/csv; charset=utf-8",
    }

    def end_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        path_lower = self.path.lower()
        if path_lower.endswith(".json") or path_lower.endswith("sw.js"):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else PORT
    handler = functools.partial(MedSupplyHandler, directory=str(BASE_DIR))
    with ThreadingHTTPServer((HOST, port), handler) as httpd:
        print(f"Project MedSupply serving at http://{HOST}:{port}")
        print("Press Ctrl+C to stop.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nShutting down server.")


if __name__ == "__main__":
    main()