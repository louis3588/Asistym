import hashlib
import hmac
import json
import unittest

from jenkins_webhook_receiver import should_trigger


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
        for field, value in [("head_branch", "development"), ("event", "pull_request"), ("conclusion", "failure"), ("path", ".github/workflows/other.yml")]:
            payload = {**self.payload, "workflow_run": {**self.payload["workflow_run"], field: value}}
            self.assertFalse(should_trigger(*self.signed(payload), self.secret))
        wrong_repository = {**self.payload, "repository": {"full_name": "other/repo"}}
        self.assertFalse(should_trigger(*self.signed(wrong_repository), self.secret))

    def test_rejects_malformed_json_even_with_a_valid_signature(self):
        body = b"not json"
        signature = "sha256=" + hmac.new(self.secret, body, hashlib.sha256).hexdigest()
        self.assertFalse(should_trigger(body, signature, self.secret))


if __name__ == "__main__":
    unittest.main()
