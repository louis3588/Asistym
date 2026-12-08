"""Run inside the converter image with --network none and no host mounts."""
import http.client
import pathlib
import socket
import subprocess
import tempfile
import time


def request(method, path, body=None, headers=None):
    connection = http.client.HTTPConnection("127.0.0.1", 8080, timeout=60)
    try:
        connection.request(method, path, body=body, headers=headers or {})
        response = connection.getresponse()
        return response.status, dict(response.getheaders()), response.read()
    finally:
        connection.close()


def main():
    with tempfile.TemporaryDirectory(prefix="asistym-smoke-") as directory:
        root = pathlib.Path(directory)
        source = root / "example.txt"
        source.write_text("Asistym private preview test\nSecond line\n", encoding="utf-8")
        result = subprocess.run(
            ["libreoffice", "-env:UserInstallation=" + (root / "profile").as_uri(),
             "--headless", "--convert-to", "doc:MS Word 97", "--outdir", directory, str(source)],
            capture_output=True, timeout=90, check=False,
        )
        document = root / "example.doc"
        if result.returncode or not document.exists():
            raise RuntimeError("Could not create a synthetic Word document.")
        data = document.read_bytes()
        assert data.startswith(bytes.fromhex("d0cf11e0a1b11ae1"))

        with socket.socket() as probe:
            probe.settimeout(2)
            try:
                probe.connect(("1.1.1.1", 443))
            except OSError:
                pass
            else:
                raise AssertionError("External network access was unexpectedly available.")

        server = subprocess.Popen(["python", "-I", "/app/server.py"])
        try:
            for _ in range(100):
                try:
                    if request("GET", "/health")[0] == 204:
                        break
                except OSError:
                    time.sleep(0.2)
            else:
                raise RuntimeError("Converter did not become ready.")

            status, headers, body = request("POST", "/convert", data, {"Content-Type": "application/octet-stream"})
            assert status == 200
            assert headers["Content-Type"] == "text/plain; charset=utf-8"
            assert headers["Cache-Control"] == "no-store"
            assert "Asistym private preview test" in body.decode("utf-8-sig")
            assert request("POST", "/convert", b"invalid")[0] == 415
            assert request("POST", "/convert", headers={"Content-Length": "10000001"})[0] == 413
            print("Real .doc conversion and isolated-container checks passed.")
        finally:
            server.terminate()
            server.wait(timeout=10)


if __name__ == "__main__":
    main()
