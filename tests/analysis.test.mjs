import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/v1/analysis/route.ts";

const image = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aW9sAAAAASUVORK5CYII=",
  "base64",
);

function upload(photos, description = "Blue ceramic mug") {
  const body = new FormData();
  body.set("description", description);
  photos.forEach((photo) => body.append("images", photo));
  return new Request("http://localhost/api/v1/analysis", { method: "POST", body });
}

function png(name = "photo.png", bytes = image) {
  return new File([bytes], name, { type: "image/png" });
}

test("rejects bad evidence before calling the provider", async (t) => {
  const provider = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Invalid evidence reached the provider");
  });
  assert.equal((await POST(upload([]))).status, 400);
  assert.equal((await POST(upload([png()], " "))).status, 400);
  assert.equal((await POST(upload([png("fake.png", "not a png")]))).status, 415);
  assert.equal((await POST(upload([png("large.png", Buffer.alloc(4_000_001))]))).status, 413);
  assert.equal(provider.mock.callCount(), 0);
});

test("sends both photos with distinct IDs and rejects invented evidence references", async (t) => {
  const originalKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-placeholder";
  t.after(() => {
    if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalKey;
  });
  const report = {
    summary: "Only the packaging is visibly damaged.",
    productMatch: "consistent",
    productMatchReason: "The mug is blue ceramic as described.",
    productMatchScore: 95,
    damage: "packaging_only",
    damageReason: "The box has a crushed corner, and the visible mug surfaces appear intact.",
    productDamageScore: 5,
    photos: [
      {
        id: "P2",
        observation: "The mug is shown from the side.",
        matchingFeatures: ["Blue glazed ceramic"],
        conflictingFeatures: [],
        damageFindings: [],
        limitations: ["The base of the mug is outside the frame."],
      },
      {
        id: "P1",
        observation: "An exterior view of the cardboard shipping box.",
        matchingFeatures: [],
        conflictingFeatures: [],
        damageFindings: [{ target: "packaging", location: "Upper corner", observation: "The cardboard is crushed." }],
        limitations: ["The box obscures the product."],
      },
    ],
    suggestedPhotos: ["Photograph the base of the mug."],
  };
  let nextReport = report;
  const provider = t.mock.method(globalThis, "fetch", async () => Response.json({
    status: "completed",
    output: [{ content: [{ type: "output_text", text: JSON.stringify(nextReport) }] }],
  }));
  const response = await POST(upload([png("same.png"), png("same.png")]));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ...report, claimSupportScore: 5 });

  const [url, init] = provider.mock.calls[0].arguments;
  assert.equal(url, "https://api.openai.com/v1/responses");
  const payload = JSON.parse(init.body);
  assert.equal(payload.store, false);
  const content = payload.input.find(({ role }) => role === "user").content;
  assert.deepEqual(content.filter(({ type }) => type === "input_text").map(({ text }) => text), [
    "Claimed product: Blue ceramic mug", "Photo ID: P1", "Photo ID: P2",
  ]);
  assert.equal(content.filter(({ type }) => type === "input_image").length, 2);

  nextReport = { ...report, photos: [{ ...report.photos[0], id: "P3" }, report.photos[1]] };
  const invalidReport = await POST(upload([png(), png()]));
  assert.equal(invalidReport.status, 502);
  assert.equal((await invalidReport.json()).code, "INVALID_PROVIDER_REPORT");

  nextReport = { ...report, photos: [report.photos[0], {
    ...report.photos[1],
    damageFindings: [{ target: "unknown", location: "Upper corner", observation: "The cardboard is crushed." }],
  }] };
  assert.equal((await POST(upload([png(), png()]))).status, 502);

  for (const score of [-1, 42.5, 101, undefined]) {
    nextReport = { ...report, productMatchScore: score };
    assert.equal((await POST(upload([png(), png()]))).status, 502);
  }

  for (const [productMatchScore, productDamageScore] of [[0, 100], [100, 100]]) {
    nextReport = { ...report, productMatchScore, productDamageScore };
    const boundaryReport = await POST(upload([png(), png()]));
    assert.equal(boundaryReport.status, 200);
    assert.equal((await boundaryReport.json()).claimSupportScore, productMatchScore);
  }
});

test("reports a missing key without returning a sample as a live result", async (t) => {
  const originalKey = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  t.after(() => {
    if (originalKey !== undefined) process.env.OPENAI_API_KEY = originalKey;
  });
  const response = await POST(upload([png()]));
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.match(body.error, /OpenAI API key/);
  assert.equal(body.code, "PROVIDER_KEY_MISSING");
  assert.equal(body.retryable, false);
});

test("distinguishes operator fixes from retryable provider errors without exposing provider messages", async (t) => {
  const originalKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-placeholder";
  t.after(() => {
    if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalKey;
  });
  let providerResponse;
  t.mock.method(globalThis, "fetch", async () => {
    if (providerResponse === "timeout") throw new DOMException("Timeout", "TimeoutError");
    return providerResponse;
  });

  const cases = [
    [401, "invalid_api_key", 503, "PROVIDER_AUTH_FAILED", false, /update the key/],
    [403, null, 503, "PROVIDER_ACCESS_FAILED", false, /project permissions/],
    [404, "model_not_found", 503, "PROVIDER_ACCESS_FAILED", false, /model access/],
    [429, "insufficient_quota", 503, "PROVIDER_QUOTA_EXCEEDED", false, /billing or usage limit/],
    [429, "credit_balance_exhausted", 503, "PROVIDER_QUOTA_EXCEEDED", false, /billing or usage limit/],
    [429, "rate_limit_exceeded", 429, "PROVIDER_RATE_LIMITED", true, /wait a moment/i],
    [503, "server_is_overloaded", 503, "PROVIDER_UNAVAILABLE", true, /try again shortly/i],
    ["timeout", null, 504, "ANALYSIS_TIMEOUT", true, /timed out/],
  ];
  for (const [upstreamStatus, providerCode, status, code, retryable, message] of cases) {
    providerResponse = upstreamStatus === "timeout" ? "timeout" : Response.json({
      error: { code: providerCode, message: "private provider details" },
    }, { status: upstreamStatus });
    const response = await POST(upload([png()]));
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.json();
    assert.equal(body.code, code);
    assert.equal(body.retryable, retryable);
    assert.match(body.error, message);
    assert.doesNotMatch(body.error, /private provider details/);
  }
});
