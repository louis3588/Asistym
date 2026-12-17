let cachedCsrfToken: string | null = null;
let csrfRequest: Promise<string> | null = null;

export async function csrfToken(): Promise<string> {
  if (cachedCsrfToken) return cachedCsrfToken;
  if (csrfRequest) return csrfRequest;

  csrfRequest = fetch("/api/auth/csrf", { credentials: "same-origin", cache: "no-store" })
    .then(async response => {
      if (!response.ok) throw new Error("Unable to connect to the service.");
      const data: { token: string } = await response.json();
      cachedCsrfToken = data.token;
      return data.token;
    })
    .finally(() => { csrfRequest = null; });

  return csrfRequest;
}

export function resetRequestCaches() {
  cachedCsrfToken = null;
  csrfRequest = null;
}

export async function sendRequest(path: string, method: string, body: unknown): Promise<Response> {
  const token = await csrfToken();

  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": token },
    body: JSON.stringify(body),
  });
  if (response.status === 400) resetRequestCaches();
  if (response.ok && (path === "/api/auth/login" || path === "/api/auth/logout")) notifySessionChanged();
  return response;
}

export function notifySessionChanged() {
  window.dispatchEvent(new Event("asistym:session-changed"));
}
