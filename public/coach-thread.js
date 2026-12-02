// Both the Transformers.js release and public Apache-2.0 model revision are pinned.
// The worker fetches model/runtime assets. Dialogue is passed only to the local pipeline.
const runtime =
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
const model = "HuggingFaceTB/SmolLM2-135M-Instruct";
const revision = "12fd25f77366fa6b3b4b768ec3050bf629380bac";
let generator;
const post = (type, text) => self.postMessage({ type, text });
async function load() {
  post("progress", "กำลังโหลดตัวประมวลผล AI…");
  const { pipeline, env } = await import(runtime);
  env.allowLocalModels = false;
  // Single thread works without cross-origin isolation on static hosts.
  env.backends.onnx.wasm.numThreads = 1;
  let shown = "";
  generator = await pipeline("text-generation", model, {
    device: "wasm",
    dtype: "q8",
    revision,
    progress_callback: (e) => {
      if (!e.file?.endsWith(".onnx")) return;
      if (e.status === "done") {
        post("progress", "ดาวน์โหลดแล้ว กำลังเตรียมโมเดลบนเครื่อง…");
        return;
      }
      if (e.status !== "progress" || !e.loaded) return;
      const mb = Math.floor(e.loaded / 1000000);
      const text =
        "ดาวน์โหลดโมเดล " +
        mb +
        " / " +
        (e.total ? Math.ceil(e.total / 1000000) : 137) +
        " MB";
      if (text !== shown) {
        shown = text;
        post("progress", text);
      }
    },
  });
  post("ready");
}
async function generate({ topic, messages }) {
  // Keep the user's exact words inside their own chat turn.
  const chat = [
    {
      role: "system",
      content:
        "You are a friendly English conversation partner. Use simple English. Topic: " +
        topic +
        ". Give a natural short reply, then ask ONE easy question. Talk to the learner directly.",
    },
    ...messages,
  ];
  const prompt = generator.tokenizer.apply_chat_template(chat, {
    tokenize: false,
    add_generation_prompt: true,
  });
  const output = await generator(prompt, {
    max_new_tokens: 40,
    return_full_text: false,
    do_sample: false,
    repetition_penalty: 1.12,
  });
  const text = output?.[0]?.generated_text?.trim();
  if (!text) throw new Error("empty generation");
  post("reply", text);
}
self.onmessage = async ({ data }) => {
  try {
    if (data?.type === "load") await load();
    else if (data?.type === "reply" && generator) await generate(data);
  } catch (error) {
    console.warn(
      "On-device English partner failed:",
      error?.message || "unknown error",
    );
    self.postMessage({
      type: "failure",
      message:
        data?.type === "load"
          ? "ดาวน์โหลดหรือเปิดโมเดลไม่สำเร็จ ตรวจพื้นที่ว่างและอินเทอร์เน็ต แล้วลองใหม่หรือเลือกบทฝึกปกติ"
          : "คู่ซ้อมบนเครื่องตอบไม่สำเร็จ ลองเปิดใหม่หรือเลือกบทฝึกปกติ",
    });
  }
};
