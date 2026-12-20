const fs = require("node:fs");
const path = require("node:path");
const dotenv = require("dotenv");
const { spawn } = require("node:child_process");

const backendDirectory = path.resolve(__dirname, "../../AsistymBackend");
const testPath = path.join(backendDirectory, ".env.neon-test");
const productionPath = path.join(backendDirectory, ".env");

if (!fs.existsSync(testPath) || !fs.existsSync(productionPath)) {
  console.error("Both the existing backend .env and the separate .env.neon-test are required.");
  process.exit(1);
}

const test = dotenv.parse(fs.readFileSync(testPath));
const production = dotenv.parse(fs.readFileSync(productionPath));
const required = ["PGHOST", "PGDATABASE", "PGUSER", "PGPASSWORD", "PGSSLMODE", "PGCHANNELBINDING"];
const r2Keys = ["R2__ENDPOINT", "R2__BUCKET", "R2__ACCESSKEYID", "R2__SECRETACCESSKEY"];
const normalisedTest = Object.fromEntries(Object.entries(test).map(([key, value]) => [key.toUpperCase(), value]));

if (required.some(key => !test[key]) || !production.PGHOST) {
  console.error("The test connection must provide all PG settings, and the production .env must contain PGHOST.");
  process.exit(1);
}

function endpoint(host) {
  return host.toLowerCase().trim().replace(/-pooler(?=\.)/, "");
}

if (endpoint(test.PGHOST) === endpoint(production.PGHOST)) {
  console.error("The test and production database hosts must be different.");
  process.exit(1);
}

const configuredR2Keys = r2Keys.filter(key => Boolean(normalisedTest[key]));
if (configuredR2Keys.length > 0 && (configuredR2Keys.length !== r2Keys.length || normalisedTest.R2__BUCKET !== "asistym-test")) {
  console.error("R2 testing requires all four R2 settings and the asistym-test bucket.");
  process.exit(1);
}

const r2Environment = Object.fromEntries(r2Keys.map(key => [key, normalisedTest[key] || ""]));
r2Environment.R2__ENABLED = configuredR2Keys.length === r2Keys.length ? "true" : "false";

const child = spawn(process.execPath, [path.join(__dirname, "start-backend.js")], {
  cwd: path.resolve(__dirname, ".."),
  env: {
    ...process.env,
    ...Object.fromEntries(required.map(key => [key, test[key]])),
    ...r2Environment,
    // Integration tests must never send real email, even if a developer's
    // production Cloudflare token is present in the local environment.
    EMAIL_SEND_ENABLED: "false",
  },
  stdio: "inherit",
});

child.on("error", error => { console.error(error.message); process.exitCode = 1; });
child.on("exit", (code, signal) => { process.exitCode = signal ? 1 : (code ?? 1); });

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => { if (!child.killed) child.kill(signal); });
}
