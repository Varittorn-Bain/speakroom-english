import { test } from "node:test";
import assert from "node:assert/strict";
import { startLocalCoach } from "../public/local-coach.js";

test("on-device chat can be cancelled while downloading or during a generated turn", async () => {
  const original = globalThis.Worker;
  let worker;
  class TestWorker {
    constructor() {
      worker = this;
      this.sent = [];
    }
    postMessage(data) {
      this.sent.push(data);
    }
    terminate() {
      this.closed = true;
    }
    event(data) {
      this.onmessage({ data });
    }
  }
  globalThis.Worker = TestWorker;
  try {
    const abort = new AbortController();
    const pending = startLocalCoach({ signal: abort.signal });
    assert.equal(worker.sent[0].type, "load");
    abort.abort();
    await assert.rejects(pending, { name: "AbortError" });
    assert.ok(worker.closed);

    const progress = [];
    const loading = startLocalCoach({ onProgress: (v) => progress.push(v) });
    worker.event({ type: "progress", text: "download" });
    assert.deepEqual(progress, ["download"]);
    worker.event({ type: "ready" });
    const local = await loading;
    await assert.rejects(local.reply({ messages: [] }));
    const messages = [{ role: "user", content: "hi" }];
    const answer = local.reply({ topic: "coffee", messages });
    await assert.rejects(local.reply({ topic: "coffee", messages }));
    assert.equal(worker.sent.at(-1).messages[0].content, "hi");
    worker.event({ type: "reply", text: "Would you like a coffee?" });
    assert.equal(await answer, "Would you like a coffee?");
    const interrupted = local.reply({ topic: "coffee", messages });
    local.close();
    await assert.rejects(interrupted, { name: "AbortError" });
    assert.ok(worker.closed);
    await assert.rejects(local.reply({ topic: "coffee", messages }));
  } finally {
    if (original) globalThis.Worker = original;
    else delete globalThis.Worker;
  }
});

test("free conversation keeps a generation short and supplements a missing question with relevant new information", async () => {
  const original = globalThis.Worker;
  let worker;
  globalThis.Worker = class {
    constructor() {
      worker = this;
    }
    postMessage() {}
    terminate() {}
    event(data) {
      this.onmessage({ data });
    }
  };
  try {
    const p = startLocalCoach();
    worker.event({ type: "ready" });
    const chat = await p;
    const line = chat.reply({
      topic: "Lunch plans",
      messages: [
        { role: "assistant", content: "What time works for you?" },
        { role: "user", content: "At three. I like pizza." },
      ],
    });
    worker.event({
      type: "reply",
      text: "Great! I like pizza as well. We could look for the",
    });
    assert.equal(
      await line,
      "I like pizza as well. Where would you like to meet?",
    );
    const qa = chat.reply({
      topic: "QA stand-up",
      messages: [{ role: "user", content: "The test failed on my phone." }],
    });
    worker.event({ type: "reply", text: "Thanks for testing it." });
    assert.equal(await qa, "Thanks for testing it. What will you do next?");
    chat.close();
  } finally {
    if (original) globalThis.Worker = original;
    else delete globalThis.Worker;
  }
});
