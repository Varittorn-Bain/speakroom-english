// Loaded only from the user's explicit on-device free-practice action.
export const localCoachDownload =
  "ดาวน์โหลดโมเดลและตัวประมวลผลจาก Hugging Face และ jsDelivr ประมาณ 140–160 MB ในครั้งแรก ข้อความสนทนาประมวลผลบนเครื่อง ระบบช่วยเติมคำถามสั้น ๆ ให้คุณคุยต่อได้ ความเร็วขึ้นกับอุปกรณ์";

function shortReply(output, topic, messages) {
  const raw = String(output || "")
    .trim()
    .replace(/\s+/g, " ");
  const sentences = (raw.match(/[^.!?]+[.!?]+/g) || []).map((s) => s.trim());
  // At the generation cap, the last clause can be cut off mid-word. Retain completed sentences.
  if (!sentences.length && raw) {
    const words = raw.split(" ");
    if (
      words.length >= 3 &&
      words.length <= 18 &&
      !/\b(a|an|the|to|and|but|or|with|of|at|is|are|you|your|my)$/i.test(raw) &&
      !/[,;:-]$/.test(raw)
    )
      sentences.push(raw + ".");
  }
  const generatedQuestion = sentences.find((s) => s.endsWith("?"));
  const statement =
    sentences.find((s) => !s.endsWith("?") && s.split(" ").length >= 4) ||
    sentences.find((s) => !s.endsWith("?"));
  if (generatedQuestion)
    return [statement, generatedQuestion].filter(Boolean).join(" ");
  const learner = messages
    .filter((m) => m.role === "user")
    .map((m) => m.content)
    .join(" ")
    .toLowerCase();
  const history = messages.map((m) => m.content.toLowerCase()).join(" ");
  let candidates = [];
  if (/lunch|dinner|coffee|meal|food|order/i.test(topic)) {
    candidates = [
      [
        "What time works for you?",
        /\b([0-9]{1,2}(:[0-9]{2})?|noon|midday|morning|afternoon|evening|tonight|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/,
      ],
      [
        "Where would you like to meet?",
        /\b(at (the |a |my |our )?(mall|caf[eé]|park|office|restaurant|market|shop)|near|next to)\b/,
      ],
      [
        "What would you like to eat?",
        /\b(pizza|rice|noodles|salad|soup|pasta|sandwich|burger|chicken|fish|sushi|like to eat|want to eat)\b/,
      ],
    ];
  } else if (/QA|test|bug|stand-up|requirement/i.test(topic)) {
    candidates = [
      [
        "Which device did you test?",
        /\b(phone|mobile|laptop|computer|tablet|desktop|android|iphone)\b/,
      ],
      [
        "What happened when you tried it?",
        /\b(fail\w*|pass\w*|error|crash\w*|blank|cannot|can.t|doesn.t|worked|nothing)\b/,
      ],
      [
        "What will you do next?",
        /\b(retest|check again|try again|will|plan to|going to)\b/,
      ],
    ];
  }
  candidates.push(
    ["Can you tell me a little more?", null],
    ["What would you like to try next?", null],
    ["What do you think about that?", null],
  );
  const next = candidates.find(
    ([q, answered]) =>
      !history.includes(q.toLowerCase()) &&
      (!answered || !answered.test(learner)),
  );
  return (
    [statement, next?.[0]].filter(Boolean).join(" ") ||
    "What would you like to talk about?"
  );
}

export function startLocalCoach({ onProgress, signal } = {}) {
  if (!globalThis.Worker || !globalThis.WebAssembly)
    return Promise.reject(new Error("เบราว์เซอร์นี้ยังเปิดคู่ซ้อมบนเครื่องไม่ได้"));
  if (signal?.aborted)
    return Promise.reject(new DOMException("ยกเลิกแล้ว", "AbortError"));
  const worker = new Worker(new URL("./coach-thread.js", import.meta.url), {
    type: "module",
  });
  let loading,
    turn,
    timer,
    closed = false;

  function end(error) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    signal?.removeEventListener("abort", close);
    worker.terminate();
    loading?.reject(error);
    turn?.reject(error);
    loading = turn = null;
  }
  function close() {
    end(new DOMException("ยกเลิกคู่ซ้อมบนเครื่องแล้ว", "AbortError"));
  }
  function deadline(ms, message) {
    clearTimeout(timer);
    timer = setTimeout(() => end(new Error(message)), ms);
  }
  function reply({ topic, messages } = {}) {
    if (closed) return Promise.reject(new Error("ปิดคู่ซ้อมแล้ว กรุณาเปิดใหม่"));
    if (turn) return Promise.reject(new Error("รอคำตอบปัจจุบันก่อน"));
    if (!Array.isArray(messages) || messages.at(-1)?.role !== "user")
      return Promise.reject(new Error("กรุณาส่งคำตอบภาษาอังกฤษก่อน"));
    const recent = messages
      .slice(-6)
      .map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: String(m.content || "").slice(0, 350),
      }))
      .filter((m) => m.content.trim());
    if (!recent.length || recent.at(-1).role !== "user")
      return Promise.reject(new Error("กรุณาส่งคำตอบภาษาอังกฤษก่อน"));
    deadline(45000, "อุปกรณ์นี้ตอบช้าเกินไป ลองบทฝึกปกติหรือเปิดคู่ซ้อมใหม่");
    return new Promise((resolve, reject) => {
      turn = {
        resolve,
        reject,
        topic: String(topic || "everyday life").slice(0, 100),
        messages: recent,
      };
      worker.postMessage({
        type: "reply",
        topic: String(topic || "everyday life").slice(0, 100),
        messages: recent,
      });
    });
  }
  const ready = new Promise((resolve, reject) => {
    loading = { resolve, reject };
  });
  worker.onmessage = ({ data }) => {
    if (closed || !data) return;
    switch (data.type) {
      case "progress":
        // Keep a slow connection alive while bytes arrive; expire an idle download.
        if (loading)
          deadline(120000, "ดาวน์โหลดหยุดไปนานเกินไป ตรวจอินเทอร์เน็ตแล้วลองใหม่");
        onProgress?.(data.text);
        break;
      case "ready":
        clearTimeout(timer);
        loading?.resolve({ reply, close });
        loading = null;
        break;
      case "reply":
        clearTimeout(timer);
        if (turn)
          turn.resolve(shortReply(data.text, turn.topic, turn.messages));
        turn = null;
        break;
      case "failure":
        end(new Error(data.message));
        break;
    }
  };
  worker.onerror = () =>
    end(new Error("โหลดคู่ซ้อมบนเครื่องไม่สำเร็จ ตรวจการเชื่อมต่อหรือเลือกบทฝึกปกติ"));
  worker.onmessageerror = () => end(new Error("เบราว์เซอร์นี้เริ่มคู่ซ้อมไม่ได้"));
  signal?.addEventListener("abort", close, { once: true });
  deadline(300000, "ดาวน์โหลดหรือเริ่มโมเดลไม่ทัน ลองใหม่ผ่าน Wi-Fi หรือเปิดบทฝึกปกติ");
  worker.postMessage({ type: "load" });
  return ready;
}
