import test from "node:test";
import assert from "node:assert/strict";
import { prepareConverterRequest, routeDocumentConversion } from "./document-conversion.js";

test("only the private conversion request reaches the converter", async () => {
  let calls = 0;
  const converter = { async fetch(request) { calls++; return new Response(await request.text()); } };
  for (const url of ["http://other.invalid/convert", "http://doc-preview.invalid/other", "http://doc-preview.invalid/convert?x=1", "https://doc-preview.invalid/convert"]) {
    const response = await routeDocumentConversion(new Request(url, { method: "POST", body: "private" }), converter);
    assert.equal(response.status, 404);
  }
  assert.equal((await routeDocumentConversion(new Request("http://doc-preview.invalid/convert"), converter)).status, 404);
  assert.equal(calls, 0);
  const response = await routeDocumentConversion(new Request("http://doc-preview.invalid/convert", { method: "POST", body: "private" }), converter);
  assert.equal(await response.text(), "private");
  assert.equal(calls, 1);
});

test("conversion input is bounded and forwarded with its original bytes", async () => {
  const request = await prepareConverterRequest(new Request("http://doc-preview.invalid/convert", { method: "POST", body: "private" }));
  assert.equal(await request.text(), "private");
  assert.equal(await prepareConverterRequest(new Request("http://doc-preview.invalid/convert", { method: "POST", body: new Uint8Array(10_000_001) })), null);
  assert.equal(await prepareConverterRequest(new Request("http://doc-preview.invalid/convert", { method: "POST" })), null);
});
