import { bindings, defineConfig, defineContainer, exports } from "cf/config";

const backend = defineContainer({
  name: "asistym-backend",
  schedulingPolicy: "durable-object",
  images: { base: { reference: process.env.ASISTYM_IMAGE || "registry.cloudflare.com/46e75c7ad1c04d452a366fab9f9a111e/asistym@sha256:cb251d82807cb0dc53356d840a42e2da2bb631c1336ed2a05dbc307debf6fbdd" } },
});

export default defineConfig({
  worker: {
    name: "asistym-api",
    entrypoint: "./worker.js",
    compatibilityDate: "2026-12-02",
    workersDev: false,
    previewUrls: false,
    exports: { BackendContainer: exports.durableObject({ storage: "sqlite", container: backend }) },
    env: {
      PGHOST: bindings.secret(), PGDATABASE: bindings.secret(), PGUSER: bindings.secret(),
      PGPASSWORD: bindings.secret(), PGSSLMODE: bindings.secret(), PGCHANNELBINDING: bindings.secret(),
      DATA_PROTECTION_CERTIFICATE: bindings.secret(), DATA_PROTECTION_PASSWORD: bindings.secret(),
    },
  },
  containers: [backend],
});
