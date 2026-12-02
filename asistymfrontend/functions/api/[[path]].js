// Keep API requests on the browser's origin while routing them to the backend Worker.
export function onRequest({ request, env }) {
  const forwarded = new Request(request);
  forwarded.headers.delete("x-asistym-client-ip");
  const clientIp = request.headers.get("cf-connecting-ip");
  if (clientIp) forwarded.headers.set("x-asistym-client-ip", clientIp);
  return env.ASISTYM_API.fetch(forwarded);
}
