import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
import { handleJenkinsWebhook } from "./jenkins-webhook.js";
import { runScheduledRecovery } from "./recovery.js";
import { runScheduledMaintenance } from "./maintenance.js";
import { prepareConverterRequest, routeDocumentConversion } from "./document-conversion.js";

const portNumber = 8080;
const timeoutMs = 120000;

function normaliseEnvironmentValue(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (trimmed.length >= 2 && ((trimmed.startsWith("\"") && trimmed.endsWith("\"")) || (trimmed.startsWith("'") && trimmed.endsWith("'")))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export class BackendContainer extends DurableObject {
  starting;

  async fetch(request) {
    this.starting ??= this.start().finally(() => { this.starting = undefined; });
    await this.starting;
    const url = new URL(request.url);
    url.protocol = "http:";
    url.host = "container";
    const forwarded = new Request(url, request);
    for (const header of ["host", "forwarded", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto"]) {
      forwarded.headers.delete(header);
    }
    return this.ctx.container.getTcpPort(portNumber).fetch(forwarded);
  }

  async start() {
    const container = this.ctx.container;
    if (!container.running) {
      if (this.env.R2_ENABLED === "true") {
        await container.interceptOutboundHttp("doc-preview.invalid", this.ctx.exports.DocumentConversionGateway);
      }
      const names = ["PGHOST", "PGDATABASE", "PGUSER", "PGPASSWORD", "PGSSLMODE", "PGCHANNELBINDING", "DATA_PROTECTION_CERTIFICATE", "DATA_PROTECTION_PASSWORD"];
      names.push("MAINTENANCE_SECRET");
      const values = Object.fromEntries(names.map(name => [name, normaliseEnvironmentValue(this.env[name])]));
      for (const name of names) if (!values[name]) throw new Error(`Missing required configuration: ${name}`);
      container.start({ image: container.images.base, instance: "lite", enableInternet: true, env: {
        PGHOST: values.PGHOST, PGDATABASE: values.PGDATABASE, PGUSER: values.PGUSER,
        PGPASSWORD: values.PGPASSWORD, PGSSLMODE: values.PGSSLMODE, PGCHANNELBINDING: values.PGCHANNELBINDING,
        DataProtection__UseDatabase: "true", DataProtection__CertificateBase64: values.DATA_PROTECTION_CERTIFICATE,
        DataProtection__CertificatePassword: values.DATA_PROTECTION_PASSWORD, CloudflareContainer: "true",
        Maintenance__Secret: values.MAINTENANCE_SECRET,
        R2__Enabled: normaliseEnvironmentValue(this.env.R2_ENABLED) || "false",
        R2__RecoveryScheduled: normaliseEnvironmentValue(this.env.R2_ENABLED) || "false",
        R2__Endpoint: normaliseEnvironmentValue(this.env.R2_ENDPOINT),
        R2__Bucket: normaliseEnvironmentValue(this.env.R2_BUCKET),
        R2__AccessKeyId: normaliseEnvironmentValue(this.env.R2_ACCESS_KEY_ID),
        R2__SecretAccessKey: normaliseEnvironmentValue(this.env.R2_SECRET_ACCESS_KEY),
        R2__RecoverySecret: normaliseEnvironmentValue(this.env.R2_RECOVERY_SECRET)
      } });
    }
    await container.setInactivityTimeout(timeoutMs);
    const port = container.getTcpPort(portNumber);
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        const response = await port.fetch("http://container/api/auth/csrf", { signal: AbortSignal.timeout(1000) });
        await response.body?.cancel();
        if (response.ok) return;
      } catch { /* The application may still be starting. */ }
      await scheduler.wait(200);
    }
    throw new Error("Backend container did not become ready");
  }
}

export class DocumentConversionGateway extends WorkerEntrypoint {
  async fetch(request) {
    return routeDocumentConversion(request, this.ctx.exports.DocumentConverter.getByName("converter"));
  }
}

export class DocumentConverter extends DurableObject {
  starting;

  async fetch(request) {
    const conversionRequest = await prepareConverterRequest(request);
    if (!conversionRequest) return new Response(null, { status: 413 });
    this.starting ??= this.start().finally(() => { this.starting = undefined; });
    await this.starting;
    return this.ctx.container.getTcpPort(portNumber).fetch(conversionRequest);
  }

  async start() {
    const container = this.ctx.container;
    if (!container.running) {
      container.start({ image: container.images.base, instance: "lite", enableInternet: false });
    }
    await container.setInactivityTimeout(timeoutMs);
    const port = container.getTcpPort(portNumber);
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        const response = await port.fetch("http://container/health", { signal: AbortSignal.timeout(1000) });
        await response.body?.cancel();
        if (response.ok) return;
      } catch { /* The converter may still be starting. */ }
      await scheduler.wait(200);
    }
    throw new Error("Document converter did not become ready");
  }
}

const deliveryLeaseMs = 5 * 60 * 1000;
const deliveryRetentionMs = 7 * 24 * 60 * 60 * 1000;

export class JenkinsDeliveryGuard extends DurableObject {
  async fetch(request) {
    if (request.method !== "POST") return new Response(null, { status: 405 });
    let message;
    try {
      message = await request.json();
    } catch {
      return new Response(null, { status: 400 });
    }
    if (!message || typeof message.deliveryId !== "string" || !/^[\w.-]{1,200}$/.test(message.deliveryId)) {
      return new Response(null, { status: 400 });
    }

    const key = `delivery:${message.deliveryId}`;
    const existing = await this.ctx.storage.get(key);
    if (message.operation === "claim") {
      const now = Date.now();
      if ((existing?.state === "complete" && now - existing.updatedAt < deliveryRetentionMs)
        || (existing?.state === "pending" && now - existing.updatedAt < deliveryLeaseMs)) {
        return Response.json({ claimed: false });
      }
      await this.ctx.storage.put(key, { state: "pending", updatedAt: now });
      return Response.json({ claimed: true });
    }
    if (message.operation === "complete") {
      await this.ctx.storage.put(key, { state: "complete", updatedAt: Date.now() });
      return Response.json({ ok: true });
    }
    if (message.operation === "release") {
      await this.ctx.storage.delete(key);
      return Response.json({ ok: true });
    }
    if (message.operation === "cleanup") {
      const cutoff = Date.now() - deliveryRetentionMs;
      const entries = await this.ctx.storage.list({ prefix: "delivery:" });
      let deleted = 0;
      for (const [entryKey, value] of entries) {
        if (value?.updatedAt < cutoff) {
          await this.ctx.storage.delete(entryKey);
          deleted++;
        }
      }
      return Response.json({ ok: true, deleted });
    }
    return new Response(null, { status: 400 });
  }
}

function deliveryGuard(ctx) {
  const namespace = ctx.exports?.JenkinsDeliveryGuard;
  if (!namespace) return undefined;
  const stub = namespace.getByName("github-workflow");
  const call = async (operation, deliveryId) => {
    const response = await stub.fetch(new Request("https://delivery-guard.invalid", {
      method: "POST",
      body: JSON.stringify({ operation, deliveryId }),
    }));
    if (!response.ok) throw new Error("Delivery guard unavailable");
    return response.json();
  };
  return {
    claim: async deliveryId => (await call("claim", deliveryId)).claimed === true,
    complete: deliveryId => call("complete", deliveryId),
    release: deliveryId => call("release", deliveryId),
  };
}

export default {
  fetch(request, env, ctx) {
    const pathname = new URL(request.url).pathname;
    if (pathname === "/internal/github-jenkins" || pathname === "/api/internal/github-jenkins") {
      return handleJenkinsWebhook(request, env, { deliveryGuard: deliveryGuard(ctx) });
    }
    return ctx.exports.BackendContainer.getByName("backend").fetch(request);
  },
  async scheduled(controller, env, ctx) {
    await runScheduledMaintenance(env, ctx);
    if (env.R2_ENABLED === "true") await runScheduledRecovery(env, ctx);
  },
};
