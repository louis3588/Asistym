const { spawn, spawnSync } = require("node:child_process");
const path = require("node:path");

const frontendDirectory = path.resolve(__dirname, "..");
const viteBinary = path.join(frontendDirectory, "node_modules", "vite", "bin", "vite.js");
const jestBinary = path.join(frontendDirectory, "node_modules", "jest", "bin", "jest.js");
const children = [];
let shuttingDown = false;

function start(command, argumentsList, environment) {
  const child = spawn(command, argumentsList, {
    cwd: frontendDirectory,
    env: { ...process.env, ...environment },
    stdio: "inherit",
  });
  children.push(child);
  return child;
}

async function waitFor(url, name, child, timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`${name} stopped before becoming ready (exit code ${child.exitCode}).`);
    }
    try {
      const response = await fetch(url, { redirect: "manual" });
      await response.body?.cancel();
      if (response.status > 0) return;
      lastError = new Error(`${name} returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  throw new Error(`Timed out waiting for ${name}: ${lastError?.message || "no response"}`);
}

function stopChildren() {
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
}

async function run() {
  const seed = spawnSync(process.execPath, [path.join(__dirname, "seed-integration-data.js")], {
    cwd: frontendDirectory,
    env: process.env,
    stdio: "inherit",
  });
  if (seed.error) throw seed.error;
  if (seed.status !== 0) throw new Error(`Integration data setup failed with exit code ${seed.status}.`);

  const backend = start(process.execPath, [path.join(__dirname, "start-test-backend.js")], {
    ASISTYM_BACKEND_PROFILE: "https",
  });
  backend.on("exit", code => {
    // A non-zero exit during normal cleanup is expected: the wrapper receives
    // SIGTERM after Jest has completed and reports that signal as its exit
    // status. It must not overwrite a successful Jest result 
    if (!shuttingDown && code && !process.exitCode) process.exitCode = code;
  });

  const frontend = start(process.execPath, [viteBinary, "--host", "127.0.0.1", "--port", "3000"], {
    BROWSER: "none",
    CI: "true",
    PORT: "3000",
    ASISTYM_FRONTEND_API_TARGET: "https://localhost:7216",
  });
  frontend.on("exit", code => {
    if (!shuttingDown && code && !process.exitCode) process.exitCode = code;
  });

  await waitFor("http://127.0.0.1:5031/api/about", "the test backend", backend);
  await waitFor("http://127.0.0.1:3000/", "the frontend development server", frontend);

  const tests = spawn(process.execPath, [jestBinary, "--testPathPatterns=src/integration", "--watch=false", "--runInBand"], {
    cwd: frontendDirectory,
    env: {
      ...process.env,
      CI: "true",
      INTEGRATION_FRONTEND_URL: "http://127.0.0.1:3000",
    },
    stdio: "inherit",
  });

  const [code, signal] = await new Promise(resolve => tests.on("exit", (exitCode, exitSignal) => resolve([exitCode, exitSignal])));
  process.exitCode = signal ? 1 : (code ?? 1);
}

run()
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(stopChildren);
