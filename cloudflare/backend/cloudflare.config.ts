import { bindings, defineConfig, defineContainer, exports, triggers } from "cf/config";

const filesEnabled = process.env.ASISTYM_ENABLE_R2 === "true";

const backend = defineContainer({
  name: "asistym-backend",
  schedulingPolicy: "durable-object",
  images: { base: { reference: "registry.cloudflare.com/46e75c7ad1c04d452a366fab9f9a111e/asistym@sha256:cb251d82807cb0dc53356d840a42e2da2bb631c1336ed2a05dbc307debf6fbdd" } },
});

export default defineConfig({
  worker: {
    name: "asistym-api",
    entrypoint: "./worker.js",
    compatibilityDate: "2026-12-02",
    workersDev: false,
    previewUrls: false,
    triggers: filesEnabled ? [triggers.scheduled({ schedule: "0 0 * * 1,4" })] : [],
    exports: { BackendContainer: exports.durableObject({ storage: "sqlite", container: backend }) },
    env: {
      PGHOST: bindings.secret(), PGDATABASE: bindings.secret(), PGUSER: bindings.secret(),
      PGPASSWORD: bindings.secret(), PGSSLMODE: bindings.secret(), PGCHANNELBINDING: bindings.secret(),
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
  containers: [backend],
});
