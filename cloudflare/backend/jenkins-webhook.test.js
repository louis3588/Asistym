import test from "node:test";
import assert from "node:assert/strict";
import { handleJenkinsWebhook, MAX_BODY_BYTES } from "./jenkins-webhook.js";

const secret = "webhook-secret";
const environment = {
  GITHUB_WEBHOOK_SECRET: secret,
  JENKINS_TRIGGER_URL: "https://jenkins.example.invalid/job/Asistym-Coverage/buildWithParameters",
  JENKINS_TRIGGER_USER: "jenkins-user",
  JENKINS_TRIGGER_TOKEN: "jenkins-token",
};

async function signedRequest(payload, headers = {}) {
  const body = JSON.stringify(payload);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signatureBytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  const signature = `sha256=${Array.from(signatureBytes, byte => byte.toString(16).padStart(2, "0")).join("")}`;
  return new Request("https://worker.example.invalid/internal/github-jenkins", {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      "x-github-event": "workflow_run",
      "x-hub-signature-256": signature,
      "x-github-delivery": "delivery-1",
      ...headers,
    },
  });
}

async function signedRequestAt(path, payload, headers = {}) {
  const request = await signedRequest(payload, headers);
  const url = new URL(request.url);
  url.pathname = path;
  return new Request(url, request);
}

function validPayload(overrides = {}) {
  return {
    action: "completed",
    repository: { full_name: "louis3588/Asistym" },
    workflow_run: {
      head_branch: "master",
      event: "push",
      conclusion: "success",
      path: ".github/workflows/main.yml",
      head_sha: "0123456789abcdef0123456789abcdef01234567",
    },
    ...overrides,
  };
}

test("queues exactly one successful master workflow and suppresses a duplicate delivery", async () => {
  const requests = [];
  let claimed = true;
  const guard = {
    async claim() { const result = claimed; claimed = false; return result; },
    async complete(id) { assert.equal(id, "0123456789abcdef0123456789abcdef01234567"); },
    async release() { assert.fail("release should not be called"); },
  };
  const fetcher = async (url, options) => { requests.push({ url, options }); return new Response(null, { status: 201 }); };
  const request = await signedRequest(validPayload());
  assert.equal((await handleJenkinsWebhook(request, environment, { deliveryGuard: guard, fetcher })).status, 202);
  assert.equal((await handleJenkinsWebhook(await signedRequest(validPayload()), environment, { deliveryGuard: guard, fetcher })).status, 202);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].options.headers.authorization, `Basic ${btoa("jenkins-user:jenkins-token")}`);
});

test("accepts the Pages proxy path used by the public GitHub webhook URL", async () => {
  const fetcher = async () => new Response(null, { status: 201 });
  const response = await handleJenkinsWebhook(
    await signedRequestAt("/api/internal/github-jenkins", validPayload()),
    environment,
    { fetcher },
  );
  assert.equal(response.status, 202);
});

test("ignores successful workflow runs outside the exact master push workflow", async () => {
  let calls = 0;
  const fetcher = async () => { calls++; return new Response(null, { status: 201 }); };
  for (const change of [
    { repository: { full_name: "louis3588/Other" } },
    { workflow_run: { head_branch: "development" } },
    { workflow_run: { event: "pull_request" } },
    { workflow_run: { conclusion: "failure" } },
    { workflow_run: { path: ".github/workflows/other.yml" } },
  ]) {
    const response = await handleJenkinsWebhook(await signedRequest(validPayload(change)), environment, { fetcher });
    assert.equal(response.status, 204);
  }
  assert.equal(calls, 0);
});

test("rejects invalid signatures and malformed delivery ids before Jenkins", async () => {
  const request = await signedRequest(validPayload(), { "x-hub-signature-256": "sha256=bad" });
  assert.equal((await handleJenkinsWebhook(request, environment)).status, 401);
  const missingDelivery = await signedRequest(validPayload(), { "x-github-delivery": "" });
  assert.equal((await handleJenkinsWebhook(missingDelivery, environment)).status, 400);
});

test("releases a delivery when Jenkins cannot be queued", async () => {
  let released = false;
  const guard = { async claim() { return true; }, async release() { released = true; }, async complete() {} };
  const response = await handleJenkinsWebhook(await signedRequest(validPayload()), environment, {
    deliveryGuard: guard,
    fetcher: async () => new Response(null, { status: 503 }),
  });
  assert.equal(response.status, 502);
  assert.equal(released, true);
});

test("rejects oversized webhook bodies", async () => {
  const request = new Request("https://worker.example.invalid/internal/github-jenkins", {
    method: "POST",
    body: "x".repeat(MAX_BODY_BYTES + 1),
    headers: { "content-length": String(MAX_BODY_BYTES + 1) },
  });
  assert.equal((await handleJenkinsWebhook(request, environment)).status, 413);
});
