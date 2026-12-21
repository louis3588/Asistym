const MAX_BODY_BYTES = 1024 * 1024;
const EXPECTED_REPOSITORY = "louis3588/Asistym";
const EXPECTED_WORKFLOW_PATH = ".github/workflows/main.yml";

function jsonResponse(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function hexBytes(value) {
  if (!/^[0-9a-f]{64}$/i.test(value)) return new Uint8Array();
  const bytes = new Uint8Array(32);
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

async function digest(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", value));
}

async function timingSafeEqual(left, right) {
  const [leftHash, rightHash] = await Promise.all([digest(left), digest(right)]);
  if (crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(leftHash, rightHash);
  let difference = 0;
  for (let index = 0; index < leftHash.length; index++) difference |= leftHash[index] ^ rightHash[index];
  return difference === 0;
}

export async function validSignature(body, signature, secret) {
  if (!secret || typeof signature !== "string" || !signature.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  return timingSafeEqual(expected, hexBytes(signature.slice(7)));
}

export function isMasterWorkflowRun(payload) {
  const run = payload?.workflow_run;
  return payload?.action === "completed"
    && payload?.repository?.full_name === EXPECTED_REPOSITORY
    && run?.head_branch === "master"
    && run?.event === "push"
    && run?.conclusion === "success"
    && run?.path === EXPECTED_WORKFLOW_PATH
    && typeof run?.head_sha === "string"
    && /^[0-9a-f]{40}$/i.test(run.head_sha);
}

function basicAuth(username, token) {
  return `Basic ${btoa(`${username}:${token}`)}`;
}

export async function handleJenkinsWebhook(request, env, dependencies = {}) {
  const url = new URL(request.url);
  if (url.pathname !== "/internal/github-jenkins" && url.pathname !== "/api/internal/github-jenkins") {
    return jsonResponse({ error: "Not found" }, 404);
  }
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const contentLength = request.headers.get("content-length");
  if (contentLength && (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_BODY_BYTES)) {
    return jsonResponse({ error: "Payload too large" }, 413);
  }

  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: "Payload too large" }, 413);
  }
  if (!(await validSignature(body, request.headers.get("x-hub-signature-256"), env.GITHUB_WEBHOOK_SECRET))) {
    return jsonResponse({ error: "Invalid signature" }, 401);
  }
  if (request.headers.get("x-github-event") !== "workflow_run") return new Response(null, { status: 204 });

  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    return jsonResponse({ error: "Invalid payload" }, 400);
  }
  if (!isMasterWorkflowRun(payload)) return new Response(null, { status: 204 });

  const deliveryId = request.headers.get("x-github-delivery");
  if (!deliveryId || deliveryId.length > 200) return jsonResponse({ error: "Missing delivery id" }, 400);
  const commitSha = payload.workflow_run.head_sha.toLowerCase();
  const guard = dependencies.deliveryGuard;
  if (guard && !(await guard.claim(commitSha))) {
    return jsonResponse({ queued: false, duplicate: true }, 202);
  }

  let triggerUrl;
  try {
    triggerUrl = new URL(env.JENKINS_TRIGGER_URL);
    if (triggerUrl.protocol !== "https:") throw new Error("Jenkins trigger URL must use HTTPS");
  } catch {
    if (guard) await guard.release(commitSha);
    return jsonResponse({ error: "Jenkins trigger is not configured" }, 503);
  }
  if (!env.JENKINS_TRIGGER_USER || !env.JENKINS_TRIGGER_TOKEN) {
    if (guard) await guard.release(commitSha);
    return jsonResponse({ error: "Jenkins trigger is not configured" }, 503);
  }

  const fetcher = dependencies.fetcher ?? fetch;
  try {
    const response = await fetcher(triggerUrl, {
      method: "POST",
      redirect: "error",
      headers: {
        authorization: basicAuth(env.JENKINS_TRIGGER_USER, env.JENKINS_TRIGGER_TOKEN),
        "x-asistym-source": "cloudflare-worker",
        "x-github-delivery": deliveryId,
      },
    });
    if (response.status !== 201 && response.status !== 200) throw new Error(`Jenkins returned ${response.status}`);
    await response.body?.cancel();
    if (guard) await guard.complete(commitSha);
    console.log(JSON.stringify({ event: "jenkins_build_queued", deliveryId, repository: EXPECTED_REPOSITORY }));
    return jsonResponse({ queued: true }, 202);
  } catch (error) {
    if (guard) await guard.release(commitSha);
    console.error(JSON.stringify({ event: "jenkins_build_queue_failed", deliveryId, error: error instanceof Error ? error.message : String(error) }));
    return jsonResponse({ error: "Unable to queue Jenkins build" }, 502);
  }
}

export { EXPECTED_REPOSITORY, EXPECTED_WORKFLOW_PATH, MAX_BODY_BYTES };
