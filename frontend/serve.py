"""Serve the review page. No build step, no dependencies.

    python frontend/serve.py            # http://127.0.0.1:5500
    python frontend/serve.py --port 8080

The page itself talks to the backend API (see frontend/config.js), which has to
be running separately: `cd backend && python -m api.server`.
"""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):  # keep the console quiet but useful
        print(f"{self.address_string()} {fmt % args}")


def parse_args(argv=None):
    parser = argparse.ArgumentParser(prog="python frontend/serve.py")
    parser.add_argument("--port", type=int, default=5500)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--api", default=None, help="hint printed at startup")
    return parser.parse_args(argv)


def main(argv=None) -> int:
    args = parse_args(argv)
    root = Path(__file__).resolve().parent
    handler = partial(Handler, directory=str(root))
    server = ThreadingHTTPServer((args.host, args.port), handler)
    api = args.api or "http://127.0.0.1:8000"
    print(f"review page on http://{args.host}:{args.port}  (expects the API at {api})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nstopped")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
