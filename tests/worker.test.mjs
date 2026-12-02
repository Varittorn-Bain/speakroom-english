import assert from "node:assert/strict";
import test from "node:test";
import worker from "../worker/index.js";

const origin = "https://speaking.example";
const fakeEnv = { OPENAI_API_KEY: "test-only" };
const sample = {
  mission: "Arrange lunch",
  prompt: "Where?",
  reply: "Near the office.",
  nextPrompt: "What time works for you?",
};

function post(path, body, type, extra = {}) {
  return new Request(origin + path, {
    method: "POST",
    body,
    headers: { origin, "content-type": type, ...extra },
  });
}

test("static assets are returned unchanged; no-key API makes no provider call", async () => {
  const asset = new Response("index");
  const env = { ASSETS: { fetch: () => asset } };
  assert.equal(await worker.fetch(new Request(origin), env), asset);
  const mode = await worker.fetch(new Request(origin + "/api/coach"), env);
  assert.deepEqual(await mode.json(), { available: false });
  assert.equal(mode.headers.get("cache-control"), "no-store");
  assert.equal(
    (await worker.fetch(post("/api/coach", "{}", "application/json"), env))
      .status,
    503,
  );
});

test("coach accepts a bounded role-play and returns an English turn from the provider", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, request) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    const params = JSON.parse(request.body);
    assert.equal(params.store, false);
    assert.deepEqual(JSON.parse(params.input), sample);
    return Response.json({
      output: [
        {
          type: "message",
          content: [{ type: "output_text", text: sample.nextPrompt }],
        },
      ],
    });
  });
  const response = await worker.fetch(
    post("/api/coach", JSON.stringify(sample), "application/json"),
    fakeEnv,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { prompt: sample.nextPrompt });
});

test("Safari audio is forwarded in a file with a supported extension", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, request) => {
    assert.equal(url, "https://api.openai.com/v1/audio/transcriptions");
    const file = request.body.get("file");
    assert.equal(file.name, "turn.mp4");
    assert.equal(file.size, 3);
    return Response.json({ text: " I can meet after lunch. " });
  });
  const response = await worker.fetch(
    post(
      "/api/transcribe",
      new Uint8Array([1, 2, 3]),
      "audio/mp4;codecs=mp4a.40.2",
    ),
    fakeEnv,
  );
  assert.deepEqual(await response.json(), { text: "I can meet after lunch." });
});

test("origin, content size and invalid JSON are checked before calling the provider", async (t) => {
  const call = t.mock.method(globalThis, "fetch", () => {
    throw new Error("unexpected");
  });
  const cross = post("/api/coach", JSON.stringify(sample), "application/json", {
    origin: "https://elsewhere.example",
  });
  assert.equal((await worker.fetch(cross, fakeEnv)).status, 403);
  assert.equal(
    (await worker.fetch(post("/api/coach", "{", "application/json"), fakeEnv))
      .status,
    400,
  );
  assert.equal(
    (
      await worker.fetch(
        post("/api/coach", "x".repeat(14 * 1024), "application/json"),
        fakeEnv,
      )
    ).status,
    413,
  );
  assert.equal(
    (await worker.fetch(post("/api/transcribe", "data", "text/plain"), fakeEnv))
      .status,
    415,
  );
  assert.equal(call.mock.callCount(), 0);
});

test("an upstream failure does not expose provider details or block local fallback", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("upstream details", { status: 429 }),
  );
  const response = await worker.fetch(
    post("/api/coach", JSON.stringify(sample), "application/json"),
    fakeEnv,
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "service_unavailable" });
});
