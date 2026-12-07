import { DurableObject } from "cloudflare:workers";
import { runScheduledRecovery } from "./recovery.js";

const portNumber = 8080;
const timeoutMs = 120000;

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
      const names = ["PGHOST", "PGDATABASE", "PGUSER", "PGPASSWORD", "PGSSLMODE", "PGCHANNELBINDING", "DATA_PROTECTION_CERTIFICATE", "DATA_PROTECTION_PASSWORD"];
      for (const name of names) {
        if (!this.env[name]) throw new Error(`Missing required configuration: ${name}`);
      }
      container.start({ image: container.images.base, instance: "lite", enableInternet: true, env: {
        PGHOST: this.env.PGHOST, PGDATABASE: this.env.PGDATABASE, PGUSER: this.env.PGUSER,
        PGPASSWORD: this.env.PGPASSWORD, PGSSLMODE: this.env.PGSSLMODE, PGCHANNELBINDING: this.env.PGCHANNELBINDING,
        DataProtection__UseDatabase: "true", DataProtection__CertificateBase64: this.env.DATA_PROTECTION_CERTIFICATE,
        DataProtection__CertificatePassword: this.env.DATA_PROTECTION_PASSWORD, CloudflareContainer: "true",
        R2__Enabled: this.env.R2_ENABLED || "false",
        R2__Endpoint: this.env.R2_ENDPOINT || "",
        R2__Bucket: this.env.R2_BUCKET || "",
        R2__AccessKeyId: this.env.R2_ACCESS_KEY_ID || "",
        R2__SecretAccessKey: this.env.R2_SECRET_ACCESS_KEY || "",
        R2__RecoverySecret: this.env.R2_RECOVERY_SECRET || ""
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

export default {
  fetch(request, env, ctx) {
    return ctx.exports.BackendContainer.getByName("backend").fetch(request);
  },
  async scheduled(controller, env, ctx) {
    await runScheduledRecovery(env, ctx);
  },
};
