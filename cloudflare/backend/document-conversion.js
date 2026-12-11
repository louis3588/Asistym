export function routeDocumentConversion(request, converter) {
  const url = new URL(request.url);
  if (url.protocol !== "http:" || url.hostname !== "doc-preview.invalid" ||
      url.pathname !== "/convert" || url.search || request.method !== "POST") {
    return new Response(null, { status: 404 });
  }

  return converter.fetch(request);
}

export async function prepareConverterRequest(request) {
  const maximumBytes = 10_000_000;
  const chunks = [];
  let total = 0;
  if (!request.body) return null;
  const reader = request.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximumBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (total === 0) return null;
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  // A fixed-length body lets the container enforce its own request-size limit.
  return new Request("http://container/convert", { method: "POST", body });
}
