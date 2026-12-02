import { test } from "node:test";
import assert from "node:assert/strict";
import { loadLog, addLog, saveClip } from "../public/storage.js";

test("separately stored sessions survive late saves, are newest first and retries stay idempotent", () => {
  const map = new Map([["unrelated", "data"]]);
  const store = {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i],
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: store,
  });
  try {
    assert.deepEqual(loadLog(), []);
    addLog({ id: "late", time: 500, week: 3 });
    addLog({ id: "early", time: 1, week: 1 });
    const log = addLog({ id: "early", time: 1000, week: 2 });
    assert.deepEqual(
      log.map((e) => [e.id, e.time, e.week]),
      [
        ["late", 500, 3],
        ["early", 1, 1],
      ],
    );
    assert.equal(map.size, 3);
    assert.throws(() => addLog({ time: 10 }), TypeError);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
});
test("an empty and oversized recording are rejected before any storage operation", async () => {
  await assert.rejects(saveClip(new Blob([]), "test"), /ว่าง/);
  await assert.rejects(
    saveClip(new Blob([new Uint8Array(12 * 1024 * 1024 + 1)]), "test"),
    /12 MB/,
  );
});
