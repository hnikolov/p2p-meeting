"""Run tests/audio-quality.html in headless Chrome (or Edge) and exit 0 on success, 1 on failure.

Usage:  python tests/run_tests.py          (set CHROME_PATH to use a specific browser binary)
"""
import http.server
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TIMEOUT_S = 90
BROWSER_CANDIDATES = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "google-chrome", "chromium", "chromium-browser", "chrome", "msedge",
]

results = None
received = threading.Event()


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_POST(self):
        global results
        if self.path != "/__results":
            self.send_error(404)
            return
        results = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.send_response(204)
        self.end_headers()
        received.set()

    def log_message(self, *args):
        pass


def find_browser():
    for candidate in [os.environ.get("CHROME_PATH")] + BROWSER_CANDIDATES:
        if candidate and (os.path.isfile(candidate) or shutil.which(candidate)):
            return shutil.which(candidate) or candidate
    sys.exit("No Chrome/Edge found. Set CHROME_PATH to the browser binary.")


def main():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/tests/audio-quality.html?report"

    with tempfile.TemporaryDirectory() as profile:
        browser = subprocess.Popen([
            find_browser(), "--headless=new", f"--user-data-dir={profile}",
            "--autoplay-policy=no-user-gesture-required", "--no-first-run", url,
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            finished = received.wait(TIMEOUT_S)
        finally:
            browser.kill()
            browser.wait()
    server.shutdown()

    if not finished:
        sys.exit(f"Timed out after {TIMEOUT_S}s without results (open {url} manually to debug).")

    for r in results:
        print(f"{'PASS' if r['pass'] else 'FAIL'}  {r['name']}")
        if r["detail"]:
            print(f"      {r['detail']}")
    failed = sum(not r["pass"] for r in results)
    print(f"\n{len(results) - failed} passed, {failed} failed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
