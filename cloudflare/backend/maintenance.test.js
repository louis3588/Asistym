import test from "node:test";
import assert from "node:assert/strict";
import { runScheduledMaintenance } from "./maintenance.js";

test("scheduled maintenance forwards its private secret and cleans Jenkins state", async () => {
  let received;
  let cleanupCalled = false;
  const ctx = {
    exports: {
      BackendContainer: { getByName: () => ({ fetch: async request => { received = request; return new Response(null, { status: 200 }); } }) },
      JenkinsDeliveryGuard: { getByName: () => ({ fetch: async request => { cleanupCalled = (await request.json()).operation === "cleanup"; return new Response(null, { status: 200 }); } }) },
    },
  };

  await runScheduledMaintenance({ MAINTENANCE_SECRET: "maintenance-secret" }, ctx);

  assert.equal(received.method, "POST");
  assert.equal(received.headers.get("X-Asistym-Maintenance-Secret"), "maintenance-secret");
  assert.equal(cleanupCalled, true);
});

test("scheduled maintenance rejects missing secrets and backend failures", async () => {
  await assert.rejects(() => runScheduledMaintenance({}, {}));
  const ctx = { exports: { BackendContainer: { getByName: () => ({ fetch: async () => new Response(null, { status: 500 }) }) } } };
  await assert.rejects(() => runScheduledMaintenance({ MAINTENANCE_SECRET: "maintenance-secret" }, ctx));
});
