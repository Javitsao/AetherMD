#!/usr/bin/env python3
"""
AetherMD Companion HTTP + SSE Live-Reload Server (Python 3.14 stdlib only)
"""

import argparse
import json
import mimetypes
import os
import queue
import threading
import time
import urllib.parse
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
APP_DIR = os.path.join(ROOT_DIR, "app")
SAMPLE_PATH = os.path.join(ROOT_DIR, "samples", "welcome.md")

ALLOWED_EXTS = {".md", ".markdown", ".mdown", ".mkd", ".mdx", ".txt"}
SKIPPED_DIRS = {".git", "node_modules", ".DS_Store", "dist", "build", "__pycache__", ".build_tmp"}

EXTRA_MIMES = {
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ttf": "font/ttf",
    ".svg": "image/svg+xml",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webp": "image/webp",
}


class WatchManager:
    def __init__(self):
        self.lock = threading.Lock()
        self.watched = {}  # path -> mtime_ns
        self.self_saves = {}  # path -> timestamp
        self.clients = []  # list[queue.Queue]

    def add_client(self):
        q = queue.Queue()
        with self.lock:
            self.clients.append(q)
        return q

    def remove_client(self, q):
        with self.lock:
            if q in self.clients:
                self.clients.remove(q)

    def watch(self, path):
        abs_path = os.path.realpath(path)
        if not os.path.isfile(abs_path):
            return
        with self.lock:
            try:
                self.watched[abs_path] = os.stat(abs_path).st_mtime_ns
            except OSError:
                pass

    def unwatch(self, path):
        abs_path = os.path.realpath(path)
        with self.lock:
            self.watched.pop(abs_path, None)

    def mark_self_save(self, path):
        abs_path = os.path.realpath(path)
        with self.lock:
            self.self_saves[abs_path] = time.time()
            try:
                self.watched[abs_path] = os.stat(abs_path).st_mtime_ns
            except OSError:
                pass

    def poll_loop(self):
        while True:
            time.sleep(0.4)
            events = []
            with self.lock:
                items = list(self.watched.items())
                for path, prev_mtime in items:
                    try:
                        st = os.stat(path)
                    except OSError:
                        continue
                    if st.st_mtime_ns != prev_mtime:
                        self.watched[path] = st.st_mtime_ns
                        last_self = self.self_saves.get(path, 0)
                        if time.time() - last_self < 0.7:
                            continue
                        try:
                            with open(path, "r", encoding="utf-8") as f:
                                content = f.read()
                            events.append({"path": path, "content": content})
                        except OSError:
                            pass
                clients_copy = list(self.clients)

            for ev in events:
                payload = f"event: fileChanged\ndata: {json.dumps(ev)}\n\n".encode("utf-8")
                for q in clients_copy:
                    q.put(payload)


WATCHER = WatchManager()
INITIAL_TARGETS = []


def guess_mime(filepath):
    ext = os.path.splitext(filepath)[1].lower()
    if ext in EXTRA_MIMES:
        return EXTRA_MIMES[ext]
    mime, _ = mimetypes.guess_type(filepath)
    return mime or "application/octet-stream"


def list_directory_tree(dir_path, depth=0):
    if depth >= 6 or not os.path.isdir(dir_path):
        return []
    dirs = []
    files = []
    try:
        entries = sorted(os.listdir(dir_path), key=lambda s: s.lower())
    except OSError:
        return []

    for name in entries:
        if name.startswith(".") or name in SKIPPED_DIRS:
            continue
        full = os.path.join(dir_path, name)
        if os.path.isdir(full):
            children = list_directory_tree(full, depth + 1)
            if children:
                dirs.append({"name": name, "path": full, "isDirectory": True, "children": children})
        else:
            ext = os.path.splitext(name)[1].lower()
            if ext in ALLOWED_EXTS:
                files.append({"name": name, "path": full, "isDirectory": False})

    return dirs + files


class AetherHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        pass

    def send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def send_file_bytes(self, filepath):
        if not os.path.isfile(filepath):
            self.send_error(404, "Not found")
            return
        with open(filepath, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", guess_mime(filepath))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        route = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if route == "/api/bootstrap":
            sample = SAMPLE_PATH if os.path.isfile(SAMPLE_PATH) else ""
            return self.send_json({"samplePath": sample, "initialPaths": INITIAL_TARGETS})

        if route == "/api/sample":
            return self.send_json({"path": SAMPLE_PATH if os.path.isfile(SAMPLE_PATH) else ""})

        if route == "/api/tree":
            target = os.path.realpath(qs.get("path", [""])[0]) if qs.get("path", [""])[0] else ""
            if not target or not os.path.isdir(target):
                return self.send_json({"root": target, "entries": []})
            return self.send_json({"root": target, "entries": list_directory_tree(target)})

        if route == "/api/read":
            target = qs.get("path", [""])[0]
            if not target or not os.path.isfile(target):
                return self.send_json({"error": "檔案不存在"}, status=404)
            try:
                with open(target, "r", encoding="utf-8") as f:
                    content = f.read()
                return self.send_json({"path": os.path.realpath(target), "content": content})
            except Exception as exc:
                return self.send_json({"error": str(exc)}, status=500)

        if route == "/api/local-asset":
            target = qs.get("path", [""])[0]
            if not target or not os.path.isfile(target):
                self.send_error(404, "Asset not found")
                return
            return self.send_file_bytes(target)

        if route == "/api/events":
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Connection", "keep-alive")
            self.end_headers()

            q = WATCHER.add_client()
            try:
                self.wfile.write(b": connected\n\n")
                self.wfile.flush()
                while True:
                    try:
                        chunk = q.get(timeout=15)
                        self.wfile.write(chunk)
                        self.wfile.flush()
                    except queue.Empty:
                        self.wfile.write(b": ping\n\n")
                        self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError):
                pass
            finally:
                WATCHER.remove_client(q)
            return

        # Serve static files under app/
        rel = "index.html" if route in ("/", "") else route.lstrip("/")
        safe_path = os.path.normpath(os.path.join(APP_DIR, rel))
        if not safe_path.startswith(os.path.abspath(APP_DIR)):
            self.send_error(403, "Forbidden")
            return
        self.send_file_bytes(safe_path)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length > 0 else b"{}"
        try:
            body = json.loads(raw.decode("utf-8"))
        except Exception:
            return self.send_json({"error": "Invalid JSON"}, status=400)

        if parsed.path == "/api/write":
            path = body.get("path", "")
            content = body.get("content", "")
            if not path:
                return self.send_json({"error": "Missing path"}, status=400)
            try:
                WATCHER.mark_self_save(path)
                with open(path, "w", encoding="utf-8") as f:
                    f.write(content)
                return self.send_json({"ok": True})
            except Exception as exc:
                return self.send_json({"error": str(exc)}, status=500)

        if parsed.path == "/api/watch":
            if body.get("path"):
                WATCHER.watch(body["path"])
            return self.send_json({"ok": True})

        if parsed.path == "/api/unwatch":
            if body.get("path"):
                WATCHER.unwatch(body["path"])
            return self.send_json({"ok": True})

        return self.send_json({"error": "Unknown endpoint"}, status=404)


def main():
    parser = argparse.ArgumentParser(description="AetherMD Companion Server")
    parser.add_argument("target", nargs="?", default=SAMPLE_PATH, help="Markdown file or folder to open")
    parser.add_argument("--port", type=int, default=8765, help="Port number (default: 8765)")
    parser.add_argument("--no-open", action="store_true", help="Do not automatically open browser")
    args = parser.parse_args()

    target_abs = os.path.realpath(args.target)
    if os.path.exists(target_abs):
        INITIAL_TARGETS.append({"path": target_abs, "isDirectory": os.path.isdir(target_abs)})

    t = threading.Thread(target=WATCHER.poll_loop, daemon=True)
    t.start()

    server = ThreadingHTTPServer(("127.0.0.1", args.port), AetherHandler)
    url = f"http://127.0.0.1:{args.port}/"
    print(f"AetherMD Server listening at {url}")
    if not args.no_open:
        threading.Timer(0.4, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down AetherMD Server.")
        server.shutdown()


if __name__ == "__main__":
    main()
