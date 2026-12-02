const logPrefix = "speaking-room:session:";
const dbName = "speaking-room-audio";
const storeName = "clips";
const maxClipBytes = 12 * 1024 * 1024;

export function loadLog() {
  const log = [];
  const storage = globalThis.localStorage;
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(logPrefix)) continue;
    const raw = storage.getItem(key);
    if (!raw) continue; // Another tab can remove its own data between the two reads.
    const entry = JSON.parse(raw);
    if (entry && typeof entry.id === "string" && Number.isFinite(entry.time))
      log.push(entry);
  }
  return log.sort((a, b) => b.time - a.time || b.id.localeCompare(a.id));
}

export function addLog(entry) {
  if (!entry || typeof entry.id !== "string" || !entry.id.trim())
    throw new TypeError("A session ID is required.");
  const key = logPrefix + entry.id;
  // Independent session keys let two open tabs finish without replacing each other's history.
  if (globalThis.localStorage.getItem(key) === null) {
    const time = Number.isFinite(entry.time) ? entry.time : Date.now();
    globalThis.localStorage.setItem(key, JSON.stringify({ ...entry, time }));
  }
  return loadLog();
}

function openClips() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error("อุปกรณ์นี้เปิดที่เก็บคลิปเสียงไม่ได้"));
      return;
    }
    const request = globalThis.indexedDB.open(dbName, 1);
    let blocked = false;
    request.onupgradeneeded = () =>
      request.result.createObjectStore(storeName, { keyPath: "id" });
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error("ปิดหน้าฝึกแท็บอื่น แล้วลองเก็บคลิปอีกครั้ง"));
    };
    request.onsuccess = () => {
      if (blocked) {
        request.result.close();
        return;
      }
      resolve(request.result);
    };
  });
}

async function runClipTransaction(mode, operation) {
  const db = await openClips();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const request = operation(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () =>
        reject(tx.error || request.error || new Error("บันทึกคลิปเสียงไม่สำเร็จ"));
      tx.onerror = () =>
        reject(tx.error || request.error || new Error("เปิดคลิปเสียงไม่สำเร็จ"));
    });
  } finally {
    db.close();
  }
}

export async function saveClip(blob, label) {
  if (!(blob instanceof Blob) || !blob.size) throw new Error("คลิปเสียงว่าง");
  if (blob.size > maxClipBytes) throw new Error("คลิปเกิน 12 MB กรุณาอัดคำตอบสั้นลง");
  if (!globalThis.crypto?.subtle)
    throw new Error("เปิดผ่าน HTTPS เพื่อบันทึกคลิปเสียง");
  // A repeated save or retry of the same audio uses the same record on this device.
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    await blob.arrayBuffer(),
  );
  const id = Array.from(new Uint8Array(digest), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  const clip = {
    id,
    label: String(label || "My recording")
      .trim()
      .slice(0, 200),
    blob,
    time: Date.now(),
  };
  await runClipTransaction("readwrite", (store) => store.put(clip));
  return clip;
}

export async function listClips() {
  const clips = await runClipTransaction("readonly", (store) => store.getAll());
  return clips.sort((a, b) => b.time - a.time || b.id.localeCompare(a.id));
}

export async function deleteClip(id) {
  await runClipTransaction("readwrite", (store) => store.delete(id));
}
