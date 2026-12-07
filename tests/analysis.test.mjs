import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/v1/analysis/route.ts";

test.beforeEach((t) => {
  for (const name of ["GOOGLE_API_KEY", "google_api_key"]) {
    const value = process.env[name];
    delete process.env[name];
    t.after(() => {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    });
  }
});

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
  let searchResponse;
  const provider = t.mock.method(globalThis, "fetch", async (url) => {
    if (url === "https://vision.googleapis.com/v1/images:annotate") return Response.json(searchResponse);
    return Response.json({ status: "completed", output: [{ content: [{ type: "output_text", text: JSON.stringify(nextReport) }] }] });
  });
  const response = await POST(upload([png("same.png"), png("same.png")]));
  assert.equal(response.status, 200);
  const { reverseImageSearch: unavailable, ...visualReport } = await response.json();
  assert.deepEqual(visualReport, { ...report, claimSupportScore: 5 });
  assert.equal(unavailable.status, "unavailable");
  assert.equal(unavailable.score, null);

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

  process.env.GOOGLE_API_KEY = "google-test-placeholder";
  const partialUrl = "https://images.example.test/partial.jpg";
  searchResponse = { responses: [{ webDetection: {
    fullMatchingImages: [{ url: "https://images.example.test/exact.jpg" }, { url: "javascript:alert(1)" }],
    partialMatchingImages: [{ url: partialUrl, score: 0.86 }, { url: "https://images.example.test/unrelated.jpg" }],
    visuallySimilarImages: [{ url: "https://stock.example.test/similar.jpg", score: 0.99 }],
    pagesWithMatchingImages: [{ url: "https://stock.example.test/listing", partialMatchingImages: [{ url: partialUrl }] }],
  } }, { error: { code: 13, message: "Private provider details" } }] };
  const searchedResponse = await POST(upload([png("same.png"), png("same.png")]));
  assert.equal(searchedResponse.status, 200);
  const searched = await searchedResponse.json();
  assert.equal(searched.claimSupportScore, 5);
  assert.equal(searched.reverseImageSearch.status, "partial");
  assert.equal(searched.reverseImageSearch.score, 5);
  assert.deepEqual(searched.reverseImageSearch.photos.map(({ id, checked }) => [id, checked]), [["P1", true], ["P2", false]]);
  assert.deepEqual(searched.reverseImageSearch.photos[0].matches.map(({ kind, flagged }) => [kind, flagged]), [
    ["full", true], ["partial", true], ["partial", false], ["visually_similar", false],
  ]);
  assert.equal(searched.reverseImageSearch.photos[0].matches[1].sourceUrl, "https://stock.example.test/listing");
  assert.doesNotMatch(JSON.stringify(searched), /google-test-placeholder|Private provider details|javascript:/);
  const googleRequest = provider.mock.calls.find(({ arguments: [endpoint] }) => endpoint === "https://vision.googleapis.com/v1/images:annotate");
  assert.equal(googleRequest.arguments[1].headers["x-goog-api-key"], "google-test-placeholder");
  assert.deepEqual(JSON.parse(googleRequest.arguments[1].body).requests.map(({ features, image }) => [features[0].type, image.content]), [
    ["WEB_DETECTION", image.toString("base64")], ["WEB_DETECTION", image.toString("base64")],
  ]);

  searchResponse = { responses: [{ webDetection: {} }, {}] };
  const clean = await (await POST(upload([png(), png()]))).json();
  assert.equal(clean.reverseImageSearch.status, "complete");
  assert.equal(clean.reverseImageSearch.score, 100);
  assert.equal(clean.claimSupportScore, 100);

  searchResponse = { responses: [{}] };
  const incomplete = await (await POST(upload([png(), png()]))).json();
  assert.equal(incomplete.reverseImageSearch.status, "partial");
  assert.equal(incomplete.reverseImageSearch.score, null);
  assert.equal(incomplete.claimSupportScore, 100);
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
