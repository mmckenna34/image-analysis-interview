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
    damage: "packaging_only",
    damageReason: "The box has a crushed corner, and the visible mug surfaces appear intact.",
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
  assert.deepEqual(await response.json(), report);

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
  assert.equal((await POST(upload([png(), png()]))).status, 502);

  nextReport = { ...report, photos: [report.photos[0], {
    ...report.photos[1],
    damageFindings: [{ target: "unknown", location: "Upper corner", observation: "The cardboard is crushed." }],
  }] };
  assert.equal((await POST(upload([png(), png()]))).status, 502);
});

test("reports a missing key without returning a sample as a live result", async (t) => {
  const originalKey = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  t.after(() => {
    if (originalKey !== undefined) process.env.OPENAI_API_KEY = originalKey;
  });
  const response = await POST(upload([png()]));
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /OpenAI API key/);
});
