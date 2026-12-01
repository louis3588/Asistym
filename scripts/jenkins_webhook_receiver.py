"""Verify GitHub workflow notifications and queue the local Jenkins report job."""

import base64
import hashlib
import hmac
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


MAX_BODY_BYTES = 1024 * 1024
# Accept both names during the repository transition; the GitHub signature is
# still required for every notification.
REPOSITORIES = frozenset({"louis3588/Catalystic", "louis3588/Asistym"})


def valid_signature(body, signature, secret):
    expected = "sha256=" + hmac.new(secret, body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature or "")


def should_trigger(body, signature, secret):
    if not valid_signature(body, signature, secret):
        return False
    try:
        payload = json.loads(body)
        run = payload["workflow_run"]
        return (
            payload["action"] == "completed"
            and payload["repository"]["full_name"] in REPOSITORIES
            and run["head_branch"] == "master"
            and run["event"] == "push"
            and run["conclusion"] == "success"
            and run["path"] == ".github/workflows/main.yml"
        )
    except (ValueError, KeyError, TypeError):
        return False


def build_handler(secret, username, api_token):
    auth = base64.b64encode(f"{username}:{api_token}".encode()).decode()

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            if self.path != "/github-workflow":
                self.send_error(404)
                return
            try:
                length = int(self.headers.get("Content-Length", ""))
                if not 0 <= length <= MAX_BODY_BYTES:
                    raise ValueError()
            except ValueError:
                self.send_error(400)
                return
            body = self.rfile.read(length)
            signature = self.headers.get("X-Hub-Signature-256")
            if not valid_signature(body, signature, secret):
                self.send_error(403)
                return
            if self.headers.get("X-GitHub-Event") != "workflow_run" or not should_trigger(body, signature, secret):
                self.send_response(200)
                self.end_headers()
                return
            request = Request("http://127.0.0.1:8080/job/Asistym-Coverage/buildWithParameters", data=b"", method="POST", headers={"Authorization": f"Basic {auth}"})
            try:
                with urlopen(request, timeout=10) as response:
                    if response.status != 201:
                        raise ValueError("Jenkins did not queue the job")
            except (HTTPError, URLError, TimeoutError, ValueError):
                self.send_error(502, "Unable to queue Jenkins job")
                return
            self.send_response(202)
            self.end_headers()

        def log_message(self, format, *args):
            pass

    return Handler


if __name__ == "__main__":
    secret = os.environ["GITHUB_WEBHOOK_SECRET"].encode()
    username = os.environ["JENKINS_TRIGGER_USER"]
    token = os.environ["JENKINS_TRIGGER_TOKEN"]
    if len(secret) < 32 or not username or not token:
        raise SystemExit("Missing or insufficient webhook credentials")
    HTTPServer(("127.0.0.1", 18761), build_handler(secret, username, token)).serve_forever()
