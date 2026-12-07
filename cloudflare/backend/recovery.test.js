import { test } from "node:test";
import assert from "node:assert/strict";
import { runScheduledRecovery } from "./recovery.js";

test("disabled recovery does not wake the container", async () => {
  await runScheduledRecovery({ R2_ENABLED: "false" }, {});
});

test("scheduled recovery forwards the secret and handles overlap", async () => {
  let received;
  const ctx = { exports: { BackendContainer: { getByName: () => ({ fetch: async request => {
    received = request;
    return new Response(null, { status: 409 });
  } }) } } };

  await runScheduledRecovery({ R2_ENABLED: "true", R2_RECOVERY_SECRET: "test-secret" }, ctx);
  assert.equal(received.method, "POST");
  assert.equal(received.headers.get("X-Asistym-Recovery-Secret"), "test-secret");
});

test("scheduled recovery fails without a secret or on backend failure", async () => {
  await assert.rejects(() => runScheduledRecovery({ R2_ENABLED: "true" }, {}));
  const ctx = { exports: { BackendContainer: { getByName: () => ({ fetch: async () => new Response(null, { status: 500 }) }) } } };
  await assert.rejects(() => runScheduledRecovery({ R2_ENABLED: "true", R2_RECOVERY_SECRET: "test-secret" }, ctx));
});
