import hashlib
import hmac
import json
import unittest
import threading
from http.client import HTTPConnection
from http.server import HTTPServer
from unittest.mock import patch

from jenkins_webhook_receiver import build_handler, should_trigger


class WorkflowNotificationTests(unittest.TestCase):
    def setUp(self):
        self.secret = b"test-secret-that-is-long-enough-for-testing"
        self.payload = {
            "action": "completed",
            "repository": {"full_name": "louis3588/Catalystic"},
            "workflow_run": {"head_branch": "master", "event": "push", "conclusion": "success", "path": ".github/workflows/main.yml"},
        }

    def signed(self, payload):
        body = json.dumps(payload).encode()
        signature = "sha256=" + hmac.new(self.secret, body, hashlib.sha256).hexdigest()
        return body, signature

    def test_accepts_only_matching_successful_workflow(self):
        body, signature = self.signed(self.payload)
        self.assertTrue(should_trigger(body, signature, self.secret))
        self.assertFalse(should_trigger(body, "sha256=bad", self.secret))
        self.assertFalse(should_trigger(body + b" ", signature, self.secret))
        renamed = {**self.payload, "repository": {"full_name": "louis3588/Asistym"}}
        self.assertTrue(should_trigger(*self.signed(renamed), self.secret))
        for field, value in [("head_branch", "development"), ("event", "pull_request"), ("conclusion", "failure"), ("path", ".github/workflows/other.yml")]:
            payload = {**self.payload, "workflow_run": {**self.payload["workflow_run"], field: value}}
            self.assertFalse(should_trigger(*self.signed(payload), self.secret))
        wrong_repository = {**self.payload, "repository": {"full_name": "other/repo"}}
        self.assertFalse(should_trigger(*self.signed(wrong_repository), self.secret))

    def test_rejects_malformed_json_even_with_a_valid_signature(self):
        body = b"not json"
        signature = "sha256=" + hmac.new(self.secret, body, hashlib.sha256).hexdigest()
        self.assertFalse(should_trigger(body, signature, self.secret))

    def test_signed_in_progress_is_acknowledged_without_queuing(self):
        server = HTTPServer(("127.0.0.1", 0), build_handler(self.secret, "test", "test"))
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        payload = {**self.payload, "action": "in_progress"}
        body, signature = self.signed(payload)
        with patch("jenkins_webhook_receiver.urlopen") as queue:
            conn = HTTPConnection("127.0.0.1", server.server_port, timeout=5)
            conn.request("POST", "/github-workflow", body, {"X-GitHub-Event": "workflow_run", "X-Hub-Signature-256": signature})
            self.assertEqual(200, conn.getresponse().status)
            conn.close()
            conn = HTTPConnection("127.0.0.1", server.server_port, timeout=5)
            conn.request("POST", "/github-workflow", body, {"X-GitHub-Event": "workflow_run", "X-Hub-Signature-256": "sha256=wrong"})
            self.assertEqual(403, conn.getresponse().status)
            conn.close()
            queue.assert_not_called()


if __name__ == "__main__":
    unittest.main()
