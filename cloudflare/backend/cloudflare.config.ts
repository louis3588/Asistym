import { bindings, defineConfig, defineContainer, exports, triggers } from "cf/config";

// R2 is part of the production backend. Set ASISTYM_ENABLE_R2=false only for
// an intentional deployment without file storage; retention maintenance still runs.
const filesEnabled = process.env.ASISTYM_ENABLE_R2 !== "false";
const backendImage = process.env.ASISTYM_IMAGE || "registry.cloudflare.com/46e75c7ad1c04d452a366fab9f9a111e/asistym-backend@sha256:028205cef7ad08f1a9efb37f73204aab080e9083a88044d5c8475dc6e3c580b0";

const backend = defineContainer({
  name: "asistym-backend",
  schedulingPolicy: "durable-object",
  images: { base: { reference: backendImage } },
});

const documentConverter = defineContainer({
  name: "asistym-document-converter",
  schedulingPolicy: "durable-object",
  images: { base: { dockerfile: "../doc-converter/Dockerfile" } },
});

export default defineConfig({
  worker: {
    name: "asistym-api",
    entrypoint: "./worker.js",
    compatibilityDate: "2026-12-09",
    workersDev: false,
    previewUrls: false,
    triggers: [triggers.scheduled({ schedule: "0 0 * * 1,4" })],
    exports: {
      BackendContainer: exports.durableObject({ storage: "sqlite", container: backend }),
      JenkinsDeliveryGuard: exports.durableObject({ storage: "sqlite" }),
      ...(filesEnabled ? { DocumentConverter: exports.durableObject({ storage: "sqlite", container: documentConverter }) } : {}),
    },
    env: {
      PGHOST: bindings.secret(), PGDATABASE: bindings.secret(), PGUSER: bindings.secret(),
      PGPASSWORD: bindings.secret(), PGSSLMODE: bindings.secret(), PGCHANNELBINDING: bindings.secret(),
      GITHUB_WEBHOOK_SECRET: bindings.secret(),
      MAINTENANCE_SECRET: bindings.secret(),
      JENKINS_TRIGGER_URL: bindings.secret(),
      JENKINS_TRIGGER_USER: bindings.secret(),
      JENKINS_TRIGGER_TOKEN: bindings.secret(),
      DATA_PROTECTION_CERTIFICATE: bindings.secret(), DATA_PROTECTION_PASSWORD: bindings.secret(),
      R2_ENABLED: bindings.text(filesEnabled ? "true" : "false"),
      ...(filesEnabled ? {
        R2_ENDPOINT: bindings.secret(),
        R2_BUCKET: bindings.secret(),
        R2_ACCESS_KEY_ID: bindings.secret(),
        R2_SECRET_ACCESS_KEY: bindings.secret(),
        R2_RECOVERY_SECRET: bindings.secret(),
      } : {}),
    },
  },
  containers: filesEnabled ? [backend, documentConverter] : [backend],
});
