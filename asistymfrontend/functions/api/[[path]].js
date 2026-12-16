// Keep API requests on the browser's origin while routing them to the backend Worker.
// The public About page is safe to cache briefly at the edge; the backend itself
// remains the source of truth and admin edits become visible after the short TTL.
export async function onRequest(context) {
  const { request, env } = context;
  const forwarded = new Request(request);
  forwarded.headers.delete("x-asistym-client-ip");
  const clientIp = request.headers.get("cf-connecting-ip");
  if (clientIp) forwarded.headers.set("x-asistym-client-ip", clientIp);

  const url = new URL(request.url);
  const cache = globalThis.caches?.default;
  if (request.method === "GET" && url.pathname === "/api/about" && cache) {
    const cacheKey = new Request(`${url.origin}${url.pathname}`, { method: "GET" });
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    const originResponse = await env.ASISTYM_API.fetch(forwarded);
    if (!originResponse.ok) return originResponse;

    const headers = new Headers(originResponse.headers);
    headers.set("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    const response = new Response(originResponse.body, {
      status: originResponse.status,
      statusText: originResponse.statusText,
      headers,
    });
    context.waitUntil?.(cache.put(cacheKey, response.clone()));
    return response;
  }

  return env.ASISTYM_API.fetch(forwarded);
}
