import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

const frontendOrigin = process.env.INTEGRATION_FRONTEND_URL || "http://127.0.0.1:3000";

function resolveUrl(input: RequestInfo | URL): URL {
  if (input instanceof URL) return input;
  return new URL(String(input), frontendOrigin);
}

function headerEntries(headers: HeadersInit | undefined): [string, string][] {
  if (!headers) return [];
  if (headers instanceof Headers) return Array.from(headers.entries());
  if (Array.isArray(headers)) return headers;
  return Object.entries(headers);
}

export class IntegrationHttpClient {
  private readonly cookies = new Map<string, string>();

  async fetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
    const url = resolveUrl(input);
    const body = typeof init.body === "string" ? init.body : undefined;
    const headers: Record<string, string> = Object.fromEntries(headerEntries(init.headers));
    if (body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
    if (body) headers["Content-Length"] = String(Buffer.byteLength(body));
    if (this.cookies.size) headers.Cookie = Array.from(this.cookies, ([name, value]) => `${name}=${value}`).join("; ");

    return new Promise((resolve, reject) => {
      const requestFunction = url.protocol === "https:" ? httpsRequest : httpRequest;
      const request = requestFunction({
        hostname: url.hostname,
        port: Number(url.port || 80),
        path: `${url.pathname}${url.search}`,
        method: init.method || "GET",
        headers,
        ...(url.protocol === "https:" ? { rejectUnauthorized: false } : {}),
      }, response => {
        for (const cookie of response.headers["set-cookie"] || []) {
          const separator = cookie.indexOf("=");
          if (separator > 0) this.cookies.set(cookie.slice(0, separator), cookie.slice(separator + 1).split(";", 1)[0]);
        }

        const chunks: Buffer[] = [];
        response.on("data", chunk => chunks.push(Buffer.from(chunk)));
        response.on("end", () => {
          const responseBody = Buffer.concat(chunks);
          const status = response.statusCode || 500;
          resolve({
            ok: status >= 200 && status < 300,
            status,
            headers: new Headers(response.headers as Record<string, string>),
            json: async () => JSON.parse(responseBody.toString("utf8")),
            text: async () => responseBody.toString("utf8"),
            arrayBuffer: async () => responseBody.buffer.slice(responseBody.byteOffset, responseBody.byteOffset + responseBody.byteLength),
          } as Response);
        });
      });
      request.on("error", reject);
      if (body) request.write(body);
      request.end();
    });
  }

  async json(path: string, body?: unknown, method = "GET"): Promise<Response> {
    const init: RequestInit = { method };
    if (body !== undefined) init.body = JSON.stringify(body);
    return this.fetch(path, init);
  }

  async csrf(): Promise<string> {
    const response = await this.fetch("/api/auth/csrf", { cache: "no-store" });
    if (!response.ok) throw new Error(`CSRF request failed with ${response.status}`);
    const data = await response.json() as { token: string };
    return data.token;
  }

  async send(path: string, body: unknown): Promise<Response> {
    const token = await this.csrf();
    return this.fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": token },
      body: JSON.stringify(body),
    });
  }
}

export function createIntegrationClient(): IntegrationHttpClient {
  return new IntegrationHttpClient();
}

export const integrationPassword = "Integration client password 123!";
export const integrationEmail = "integration-client@asistym.invalid";
