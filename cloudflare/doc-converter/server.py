import http.server
import pathlib
import os
import signal
import subprocess
import tempfile

MAX_DOCUMENT = 10_000_000
MAX_PREVIEW = 1_000_000
OLE_SIGNATURE = bytes.fromhex("d0cf11e0a1b11ae1")


def convert(document):
    if not document.startswith(OLE_SIGNATURE):
        raise ValueError("Invalid document")

    with tempfile.TemporaryDirectory(prefix="asistym-doc-") as directory:
        root = pathlib.Path(directory)
        source = root / "document.doc"
        source.write_bytes(document)
        profile = (root / "profile").as_uri()
        process = subprocess.Popen(
            ["libreoffice", f"-env:UserInstallation={profile}", "--headless", "--convert-to", "txt:Text", "--outdir", directory, str(source)],
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
        try:
            return_code = process.wait(timeout=30)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait()
            raise
        output = root / "document.txt"
        if return_code != 0 or not output.is_file() or output.stat().st_size > MAX_PREVIEW:
            raise ValueError("Document cannot be converted")
        text = output.read_bytes()
        text.decode("utf-8-sig")
        return text


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_GET(self):
        self.send_response(204 if self.path == "/health" else 404)
        self.end_headers()

    def do_POST(self):
        if self.path != "/convert":
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            self.send_error(411)
            return
        if length < 1 or length > MAX_DOCUMENT:
            self.send_error(413)
            return
        self.connection.settimeout(35)
        document = self.rfile.read(length)
        if len(document) != length:
            self.send_error(400)
            return
        try:
            result = convert(document)
        except (ValueError, UnicodeError, subprocess.TimeoutExpired):
            self.send_error(415)
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(result)))
        self.end_headers()
        self.wfile.write(result)


if __name__ == "__main__":
    http.server.HTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
