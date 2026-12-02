import { elapsed, pauseClock } from "./routine.js";
import { lessons, createSession, respond, summarize } from "./lessons.js";
import { speak, stopSpeaking, startVoice, cancelVoice } from "./audio.js";
import { loadLog, addLog, saveClip, listClips, deleteClip } from "./storage.js";

const main = document.querySelector("main");
const nav = document.querySelector("nav");
const paths = {
  home: "M3 10l9-7 9 7v10H5V10 M9 20v-6h6v6",
  book: "M3 5c3-1 6 0 9 2 3-2 6-3 9-2v14c-3-1-6 0-9 2-3-2-6-3-9-2z M12 7v14",
  chart: "M4 20h16 M7 16v-5 M12 16V6 M17 16v-7",
  mic: "M9 6a3 3 0 016 0v6a3 3 0 01-6 0z M5 11v1a7 7 0 0014 0v-1 M12 20v2 M9 22h6",
  coffee:
    "M4 8h13v5a6 6 0 01-6 6H9a5 5 0 01-5-5z M17 9h2a3 3 0 010 6h-2 M3 21h16 M7 5V3 M11 5V2",
  work: "M3 7h18v13H3z M8 7V4h8v3 M3 11c6 4 12 4 18 0 M10 13h4",
  play: "M8 4l12 8-12 8z",
  time: "M12 3a9 9 0 100 18 9 9 0 000-18z M12 7v6l4 2",
  arrow: "M4 12h15 M13 5l7 7-7 7",
  go: "M9 5l7 7-7 7",
  back: "M20 12H5 M11 5l-7 7 7 7",
  sound: "M3 10h4l5-5v14l-5-5H3z M16 9a5 5 0 010 6 M19 6a9 9 0 010 12",
  check: "M4 12l5 5L20 6",
  bulb: "M8 16c0-2-3-3-3-7a7 7 0 0114 0c0 4-3 5-3 7z M9 20h6",
  stop: "M6 6h12v12H6z",
  repeat: "M19 8a8 8 0 10.5 8 M20 3v6h-6",
  flag: "M5 21V3 M5 4c5-3 9 3 14 0v10c-5 3-9-3-14 0",
};
const icon = (key) =>
  '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
  paths[key] +
  '"/></svg>';
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const button = (action, label, style = "control", image = "") =>
  '<button type="button" class="' +
  style +
  '" data-act="' +
  action +
  '">' +
  (image ? icon(image) : "") +
  label +
  "</button>";
const get = (id) => lessons.find((x) => x.id === id);
const sections = [
  ["today", "home", "วันนี้"],
  ["library", "book", "บทฝึก"],
  ["progress", "chart", "พัฒนาการ"],
];
const localDate = (t) =>
  new Date(t).toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const uid = () =>
  window.crypto?.randomUUID?.() ||
  Date.now().toString(36) + Math.random().toString(36).slice(2);
const draftKey = "speakroom-session-v1";
let log;
try {
  log = loadLog();
} catch {
  log = [];
}
let filter = "all",
  session = null,
  report = null,
  micState = "",
  control = null,
  pending = false,
  alertMsg = "",
  clip = null,
  clipUrl = "",
  clipStored = false,
  answer = "",
  inputKind = "",
  hintLevel = 0,
  editor = false,
  consent = false,
  useCloud = false,
  cloudReady = false,
  modeDialog = false,
  archiveUrls = [],
  viewToken = 0,
  ttsSerial = 0;
let disposeCoach = null;
let currentView = "",
  toastTimer;
function toast(m) {
  const e = document.querySelector("#toast");
  e.textContent = m;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    e.textContent = "";
  }, 3500);
}
function readDraft() {
  try {
    const d = JSON.parse(sessionStorage.getItem(draftKey));
    return d?.state &&
      get(d.state.id) &&
      !d.state.done &&
      Array.isArray(d.messages)
      ? d
      : null;
  } catch {
    return null;
  }
}
function persist() {
  try {
    if (session && !session.state.done)
      sessionStorage.setItem(draftKey, JSON.stringify(session));
    else sessionStorage.removeItem(draftKey);
  } catch {}
}
function releaseClip() {
  if (clipUrl) URL.revokeObjectURL(clipUrl);
  clip = null;
  clipUrl = "";
  clipStored = false;
}
function resetInput() {
  releaseClip();
  answer = "";
  inputKind = "";
  editor = false;
  hintLevel = 0;
  alertMsg = "";
  modeDialog = false;
}
function stopAudio() {
  ++ttsSerial;
  cancelVoice();
  stopSpeaking();
  control = null;
  micState = "";
}
function navTo(to) {
  if (location.hash === "#" + to) route();
  else location.hash = to;
}
function dailyRoutine(l, s) {
  if (s.assessment) return "";
  const m = elapsed(),
    e = Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
  return (
    '<details><summary>แผนฝึก 20 นาที · วันนี้ <span class="count" data-elapsed>' +
    e +
    '</span></summary><ol class="routine"><li><strong>3 นาที · ทวนวลี</strong><p>ลองนึกประโยคที่คุณจะใช้ในภารกิจนี้ก่อนเปิดคำใบ้</p></li><li><strong>3 นาที · ฟังตัวอย่าง</strong><p>ฟังแล้วจับใจความว่าอีกฝ่ายต้องการรู้อะไร</p>' +
    button("sample", "ฟังบทสนทนาสั้น ๆ", "control", "sound") +
    "</li><li><strong>6 นาที · คุยรอบแรก</strong><p>กดไมค์แล้วโต้ตอบจนบรรลุภารกิจ</p></li><li><strong>6 นาที · ลองรอบสอง</strong><p>ดูคำแนะนำเมื่อจบรอบ แล้วลองอีกครั้งด้วยข้อมูลใหม่</p></li><li><strong>2 นาที · ทบทวน</strong><p>สรุปสิ่งที่ตกลงกัน และเลือกวลีที่จะใช้พรุ่งนี้</p></li></ol></details>"
  );
}
function toastOrInline(msg) {
  alertMsg = msg;
  const e = document.querySelector("#alertLine");
  if (e) {
    e.hidden = !msg;
    e.textContent = msg;
  } else if (msg) toast(msg);
}
function card(l) {
  return (
    '<button class="card" data-start="' +
    l.id +
    '"><span class="badge ' +
    l.category +
    '">' +
    icon(l.category === "work" ? "work" : "coffee") +
    '</span><span><small lang="en">' +
    esc(l.englishTitle) +
    "</small><h3>" +
    esc(l.title) +
    '</h3></span><span class="go">' +
    icon("go") +
    "</span></button>"
  );
}
function head(h, extra = "") {
  return '<div class="pagehead"><h1>' + h + "</h1>" + extra + "</div>";
}
function pickToday() {
  const previous = log.filter((x) => !x.assessment && !x.partial);
  const index = previous.length;
  return index === 0
    ? get("lunch")
    : index === 1
      ? get("qa-update")
      : lessons[(index - 1) % lessons.length];
}
function reviewState() {
  try {
    return JSON.parse(localStorage.getItem("speakroom-reviews") || "{}");
  } catch {
    return {};
  }
}
function duePhrases() {
  const records = reviewState(),
    seen = new Set(),
    result = [];
  const today = new Date().setHours(0, 0, 0, 0);
  for (const row of log) {
    if (!row.phrase || seen.has(row.phrase)) continue;
    seen.add(row.phrase);
    const learned = new Date(row.time).setHours(0, 0, 0, 0);
    const saved = records[row.phrase];
    const stage = saved?.source === row.id ? saved.stage : 0;
    const due = saved?.source === row.id ? saved.next : learned + 86400000;
    if (stage < 2 && today >= due)
      result.push({ row, phrase: row.phrase, stage, learned, due });
  }
  return result.sort((a, b) => a.due - b.due);
}
function markReview(remembered) {
  const item = duePhrases()[0];
  if (!item) return;
  const records = reviewState(),
    tomorrow = new Date();
  tomorrow.setHours(0, 0, 0, 0);
  tomorrow.setDate(tomorrow.getDate() + 1);
  records[item.phrase] = {
    source: item.row.id,
    stage: remembered ? item.stage + 1 : item.stage,
    next: remembered
      ? Math.max(tomorrow.getTime(), item.learned + 7 * 86400000)
      : tomorrow.getTime(),
  };
  try {
    localStorage.setItem("speakroom-reviews", JSON.stringify(records));
  } catch {
    toast("เก็บผลทวนวลีไม่ได้");
    return;
  }
  if (duePhrases().length) review();
  else navTo("today");
}
function today() {
  const l = pickToday(),
    resume = session || readDraft(),
    featured = l.id === "lunch",
    prev = duePhrases();
  const stamps = new Set(log.map((x) => localDate(x.time)));
  const start = new Date();
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const names = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];
  let days = "";
  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const hit = stamps.has(localDate(d));
    days +=
      '<span aria-label="' +
      esc(localDate(d)) +
      (hit ? " ฝึกแล้ว" : "") +
      '" class="day ' +
      (hit ? "hit " : "") +
      (localDate(d) === localDate(Date.now()) ? "current" : "") +
      '">' +
      (hit ? icon("check") : names[i]) +
      "</span>";
  }
  main.innerHTML =
    head(
      "ฝึกพูดวันนี้",
      '<span class="pill">' + icon("time") + "20 นาที / วัน</span>",
    ) +
    '<section class="hero"><div class="herotext"><span class="meta">' +
    icon(l.category === "daily" ? "coffee" : "work") +
    " " +
    (l.category === "daily" ? "ชีวิตประจำวัน" : "ภาษาอังกฤษที่ทำงาน") +
    ' · A2</span><h2 lang="en">' +
    (featured ? "Lunch with<br>a friend" : esc(l.englishTitle)) +
    '</h2><p class="thai">' +
    esc(l.title) +
    '</p><button class="btn light" data-start="' +
    l.id +
    '">' +
    icon("mic") +
    "เริ่มฝึกพูด " +
    icon("arrow") +
    "</button></div>" +
    (featured
      ? '<img class="herophoto" src="./lunch.jpg" alt="เพื่อนสองคนคุยกันที่โต๊ะในคาเฟ่">'
      : '<div class="herophoto heroGraphic" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>') +
    "</section>" +
    (resume
      ? '<div class="smallbox actions">' +
        icon("repeat") +
        "<span>ค้างไว้ที่ " +
        esc(get(resume.state.id).title) +
        "</span>" +
        button("resume", "ฝึกต่อ", "inline") +
        "</div>"
      : "") +
    '<section class="section"><div class="sectionhead"><h2>เลือกบทสนทนา</h2><a class="textbutton" href="#library">ดูทุกบท ' +
    icon("go") +
    '</a></div><div class="cards">' +
    card(get("lunch")) +
    card(get("qa-update")) +
    "</div></section>" +
    '<section class="section twocol"><div class="panel"><h3>สัปดาห์นี้</h3><p class="tiny">เป้าหมายฝึก 5 วัน</p><div class="days">' +
    days +
    '</div></div><div class="panel"><h3>' +
    (prev.length ? "วลีที่ถึงเวลาทวน" : "วัดจุดเริ่มต้น") +
    '</h3><p class="sub">' +
    (prev.length
      ? "ลองนึกวลีจากบท " + esc(get(prev[0].row.lesson)?.title || "ที่ฝึก")
      : "ลองโจทย์ใหม่ก่อนดูคำใบ้ เก็บไว้เทียบกับครั้งหน้า") +
    "</p>" +
    button(
      prev.length ? "review" : "assessment",
      prev.length ? "เริ่มทวนวลี" : "เริ่มวัดผล",
      "inline",
    ) +
    "</div></section>";
}
function library() {
  main.innerHTML =
    head("คลังบทฝึก", '<span class="pill">8 สัปดาห์ · 16 บท</span>') +
    '<a class="textbutton back" href="#coach">' +
    icon("mic") +
    " คุยอิสระกับ AI ในเครื่อง</a>" +
    '<div class="filters">' +
    [
      ["all", "ทั้งหมด"],
      ["daily", "ชีวิตประจำวัน"],
      ["work", "การทำงาน"],
    ]
      .map(
        ([id, t]) =>
          '<button class="filter" data-filter="' +
          id +
          '" aria-pressed="' +
          (filter === id) +
          '">' +
          t +
          "</button>",
      )
      .join("") +
    "</div>" +
    Array.from(
      { length: 8 },
      (_, i) =>
        '<h2 class="week">สัปดาห์ที่ ' +
        (i + 1) +
        '</h2><div class="cards">' +
        lessons
          .filter(
            (l) =>
              l.week === i + 1 && (filter === "all" || l.category === filter),
          )
          .map(card)
          .join("") +
        "</div>",
    ).join("");
}
function newSession(id, assessment = false, sameVariant) {
  const variant =
    sameVariant ??
    log.filter((r) => r.lesson === id && Boolean(r.assessment) === assessment)
      .length;
  stopAudio();
  resetInput();
  report = null;
  pending = false;
  session = {
    id: uid(),
    state: createSession(id, { assessment, variant }),
    messages: [],
    kinds: [],
    hintCount: 0,
    hintsByTurn: [],
    started: Date.now(),
    solo: false,
  };
  persist();
  if (location.hash === "#practice") route();
  else {
    history.pushState(null, "", "#practice");
    route();
  }
  playPrompt();
}
async function playPrompt() {
  if (!session || micState || pending) return;
  const serial = ++ttsSerial;
  const ok = await speak(session.state.prompt);
  if (!ok && serial === ttsSerial && currentView === "practice" && !micState)
    toastOrInline("ยังเล่นเสียงไม่ได้ ลองแตะฟังอีกครั้งและตรวจระดับเสียงของอุปกรณ์");
}
function practice() {
  if (!session) {
    session = readDraft();
    if (!session) {
      navTo("today");
      return;
    }
  }
  const s = session.state,
    l = get(s.id),
    active = !!micState,
    last = session.messages.at(-1);
  const shownHint = hintLevel > 0 && !s.assessment;
  const needEditor = editor || answer;
  main.innerHTML =
    '<div class="practiceWrap"><a href="#today" class="textbutton back">' +
    icon("back") +
    "พักบทฝึก</a>" +
    head(esc(l.title)) +
    '<div class="chiprow"><span class="chip ' +
    (l.category === "daily" ? "leaf" : "peach") +
    '">' +
    esc(l.englishTitle) +
    '</span><span class="tiny">' +
    (s.assessment ? "รอบวัดผล · ปิดคำใบ้" : "รอบฝึก") +
    " · " +
    (session.solo ? "ซ้อมเสียงด้วยตัวเอง" : "เป้าหมาย " + s.turn + "/3") +
    "</span></div>" +
    '<section class="practice"><div class="tiny">ภารกิจของคุณ</div><p>' +
    esc(s.mission) +
    "</p>" +
    '<div class="promptCard"><div class="chiprow"><span class="tiny">คู่สนทนา</span></div><p lang="en">' +
    esc(s.prompt) +
    "</p>" +
    button("listen", "ฟังอีกครั้ง", "inline", "sound") +
    "</div>" +
    (last
      ? '<div class="usertext"><small>คุณตอบ</small><p lang="en">' +
        esc(last.text) +
        "</p></div>"
      : "") +
    '<div id="alertLine" class="notice" role="status" ' +
    (!alertMsg ? "hidden" : "") +
    ">" +
    esc(alertMsg) +
    "</div>" +
    '<div class="actions"><button class="btn mic ' +
    (active ? "danger" : "") +
    '" data-act="mic" ' +
    (pending ? "disabled" : "") +
    ">" +
    icon(active ? "stop" : "mic") +
    (micState === "starting"
      ? "ยกเลิกการเปิดไมค์"
      : micState === "recording"
        ? "หยุดอัดเสียง"
        : active
          ? "พูดจบแล้ว"
          : pending
            ? "กำลังประมวลผล…"
            : "กดเพื่อพูด") +
    "</button>" +
    (!active && !pending && !s.assessment
      ? button("hint", "คำใบ้", "control", "bulb")
      : "") +
    "</div>" +
    (active
      ? '<p role="status" class="modeNote">' +
        (micState === "starting" ? "กำลังขอสิทธิ์ไมโครโฟน…" : "กำลังฟังภาษาอังกฤษ…") +
        "</p>"
      : "") +
    (modeDialog
      ? '<div class="smallbox"><p>เบราว์เซอร์อาจส่งเสียงให้บริการถอดเสียงของ Apple หรือ Google ตามอุปกรณ์ที่ใช้ คุณเลือกอัดและฟังเองในเครื่องได้</p><div class="actions">' +
        button("acceptvoice", "ใช้ไมค์ถอดเสียง", "btn") +
        button("record", "อัดในเครื่อง", "control") +
        "</div></div>"
      : "") +
    (shownHint
      ? '<div class="smallbox"><p>' +
        esc(s.hint) +
        "</p>" +
        (hintLevel > 1
          ? '<p lang="en" class="en">' + esc(s.example) + "</p>"
          : button("hint", "ดูประโยคตัวอย่าง", "inline")) +
        "</div>"
      : "") +
    (clip
      ? '<div class="smallbox"><strong>เสียงของคุณ</strong><audio controls src="' +
        clipUrl +
        '"></audio><div class="actions">' +
        button(
          "saveclip",
          clipStored ? "บันทึกแล้ว" : "เก็บคลิปในเครื่อง",
          "control",
        ) +
        button("solo", "ฝึกต่อด้วยเสียงที่อัด", "inline") +
        '</div><p class="tiny">หากต้องการให้คู่ซ้อมตอบตามเนื้อหา กรอกสิ่งที่พูดด้านล่าง</p></div>'
      : "") +
    (needEditor
      ? '<form id="replyForm" class="spacer"><label for="reply">' +
        (inputKind === "voice"
          ? "ตรวจข้อความที่ถอดจากเสียง"
          : inputKind === "manual-voice"
            ? "บอกว่าในคลิปคุณพูดว่าอะไร"
            : "คำตอบภาษาอังกฤษ") +
        '</label><textarea class="input" lang="en" dir="auto" maxlength="600" id="reply" placeholder="Your reply…" required>' +
        esc(answer) +
        '</textarea><button class="btn" ' +
        (pending || active ? "disabled" : "") +
        ">" +
        icon("arrow") +
        "ส่งคำตอบ</button></form>"
      : "") +
    (!active && !pending
      ? '<div class="actions spacer">' +
        (!needEditor ? button("type", "พิมพ์คำตอบ", "inline") : "") +
        button("record", "อัดเสียงไว้ฟังเอง", "inline") +
        "</div>"
      : "") +
    "</section>" +
    dailyRoutine(l, s) +
    "<details><summary>วิธีฝึกและการใช้เสียง</summary><p>ลองตอบเองก่อน คุยให้จบแล้วเลือกแก้หนึ่งจุด รอบต่อไปลองตอบคำถามที่เปลี่ยนไป หากฟังไม่ทัน ให้ถาม “Could you say that again?”</p><p>คู่ซ้อมในเครื่องใช้บทโต้ตอบตามคำที่จับได้ การถอดเสียงขึ้นกับเบราว์เซอร์ คลิปจะเก็บในอุปกรณ์เฉพาะเมื่อกดเก็บ</p>" +
    (cloudReady
      ? "<p>คู่ซ้อม AI ออนไลน์จะส่งข้อความและเสียงที่เลือกถอดให้ OpenAI</p>" +
        button("cloud", useCloud ? "ปิดคู่ซ้อมออนไลน์" : "เปิดคู่ซ้อม OpenAI", "control")
      : "") +
    "</details>" +
    (session.messages.length
      ? "<details><summary>บทสนทนาที่ผ่านมา</summary>" +
        session.messages
          .map(
            (m) =>
              '<p class="tiny">' +
              esc(m.prompt) +
              "</p><p>" +
              esc(m.text) +
              "</p>",
          )
          .join("") +
        "</details>"
      : "") +
    button("finish", "จบรอบและดูสรุป", "textbutton") +
    "</div>";
}
async function capture(mode) {
  if (!session || pending) return;
  if (micState) {
    if (micState === "starting") cancelVoice();
    else control?.stop();
    return;
  }
  if (!consent && mode === "auto" && !useCloud) {
    modeDialog = true;
    practice();
    return;
  }
  modeDialog = false;
  stopSpeaking();
  ++ttsSerial;
  alertMsg = "";
  const sid = session.id;
  const valid = () => session?.id === sid && currentView === "practice";
  const hooks = {
    mode: useCloud ? "record" : mode,
    onState: (v) => {
      if (valid()) {
        micState = v === "done" ? "" : v;
        practice();
      }
    },
    onError: (m) => {
      if (valid()) {
        alertMsg = m;
        editor = true;
        practice();
      }
    },
    onTranscript: (t) => {
      if (valid()) {
        answer = t;
        inputKind = "voice";
        editor = true;
        practice();
      }
    },
    onRecording: async (b) => {
      if (!valid()) return;
      releaseClip();
      clip = b;
      clipUrl = URL.createObjectURL(b);
      inputKind = "manual-voice";
      answer = "";
      editor = true;
      if (useCloud && mode === "auto") {
        pending = true;
        practice();
        try {
          const res = await fetch("./api/transcribe", {
            method: "POST",
            headers: { "Content-Type": b.type || "audio/webm" },
            body: b,
            signal: AbortSignal.timeout(22000),
          });
          if (!res.ok) throw Error();
          const data = await res.json();
          if (!valid()) return;
          if (typeof data.text !== "string" || !data.text.trim()) throw Error();
          answer = data.text;
          inputKind = "voice";
        } catch {
          if (valid()) alertMsg = "ถอดเสียงออนไลน์ไม่ได้ ยังฟังคลิปหรือพิมพ์สิ่งที่พูดได้";
        } finally {
          if (valid()) pending = false;
        }
      }
      if (valid()) practice();
    },
  };
  control = await startVoice(hooks);
}
async function sendReply() {
  if (!session || pending || micState) return;
  const text = document.querySelector("#reply")?.value.trim();
  if (!text) return;
  const st = session.state,
    sid = session.id,
    k = inputKind || "typed";
  const newer = respond(st, text);
  session.messages.push({ prompt: st.prompt, text });
  session.kinds.push(k);
  if (useCloud && !newer.done && !st.assessment) {
    pending = true;
    practice();
    try {
      const res = await fetch("./api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mission: st.mission,
          prompt: st.prompt,
          reply: text,
          nextPrompt: newer.prompt,
        }),
        signal: AbortSignal.timeout(13000),
      });
      if (res.ok) {
        const d = await res.json();
        if (typeof d.prompt === "string" && d.prompt.trim())
          newer.prompt = d.prompt;
      }
    } catch {
    } finally {
      if (session?.id === sid) pending = false;
    }
  }
  if (session?.id !== sid) return;
  session.state = newer;
  resetInput();
  if (newer.done) {
    finish();
    return;
  }
  persist();
  if (currentView === "practice") {
    practice();
    playPrompt();
  }
}
function soloAdvance() {
  if (!session || !clip) return;
  const s = session.state;
  session.solo = true;
  session.kinds.push("solo");
  session.messages.push({ prompt: s.prompt, text: "(อัดเสียงด้วยตัวเอง)" });
  if (s.turn >= 3) {
    finish();
    return;
  }
  const prompts =
    s.kind === "schedule"
      ? ["Would a different time work for you?", "What time did we agree on?"]
      : ["Could you tell me a little more?", "What should we do next?"];
  session.state = {
    ...s,
    turn: s.turn + 1,
    prompt: prompts[s.turn - 1],
    hint: "เล่ารายละเอียดเพิ่มหนึ่งอย่าง หรือตกลงขั้นต่อไป",
    example: "Could you say that again?",
  };
  resetInput();
  persist();
  practice();
  playPrompt();
}
function finish() {
  if (!session) return;
  stopAudio();
  const s = session.state,
    summary = summarize(s);
  const solo = session.solo;
  const mode = solo
    ? "solo"
    : session.kinds.length && session.kinds.every((x) => x === "voice")
      ? "voice"
      : session.kinds.some((x) => x === "manual-voice" || x === "voice")
        ? "mixed"
        : "typed";
  report = {
    id: session.id,
    time: Date.now(),
    start: session.started,
    lesson: s.id,
    variant: s.variant,
    assessment: s.assessment,
    mode,
    solo,
    partial: solo ? session.kinds.length < 3 : !s.done,
    hints: session.hintCount,
    items: summary.items.map((it, i) => ({
      ...it,
      hinted: session.hintsByTurn.includes(i + 1),
    })),
    tip: summary.tip,
    phrase: summary.phrase,
    checked: [],
    last: s.done ? s.prompt : "",
  };
  try {
    if (session.kinds.length) log = addLog(report);
  } catch {
    toast("อุปกรณ์นี้เก็บประวัติไม่ได้");
  }
  session = null;
  persist();
  resetInput();
  navTo("result");
}
const modeName = {
  voice: "ตอบด้วยเสียง",
  typed: "พิมพ์ตอบ",
  mixed: "เสียงและข้อความ",
  solo: "อัดเสียง · ประเมินตัวเอง",
};
function result() {
  if (!report) {
    navTo("progress");
    return;
  }
  const r = report,
    l = get(r.lesson);
  main.innerHTML =
    '<div class="practiceWrap"><a class="textbutton back" href="#today">' +
    icon("back") +
    "วันนี้</a>" +
    head("สรุปรอบฝึก") +
    '<div class="practice"><div class="chiprow"><span class="chip leaf">' +
    esc(l.title) +
    '</span><span class="tiny">' +
    modeName[r.mode] +
    (r.assessment ? " · วัดผล" : "") +
    "</span></div>" +
    (r.last ? '<p lang="en" class="en spacer">' + esc(r.last) + "</p>" : "") +
    '<h3 class="spacer">' +
    (r.solo ? "ลองเช็กสิ่งที่พูดได้เอง" : "สิ่งที่สื่อสารได้") +
    "</h3>" +
    (r.mode !== "voice"
      ? '<p class="tiny">รอบนี้ไม่ได้ประเมินความคล่องจากเสียง</p>'
      : '<p class="tiny">ประเมินเนื้อหาจากข้อความที่คุณยืนยัน</p>') +
    '<ul class="checklist">' +
    r.items
      .map(
        (item, i) =>
          "<li>" +
          (r.solo
            ? '<label><input type="checkbox" data-check="' +
              i +
              '" ' +
              (r.checked?.includes(i) ? "checked" : "") +
              "> " +
              esc(item.label) +
              "</label>"
            : '<strong class="' +
              (item.met ? "pass" : "test") +
              '">' +
              (item.met
                ? item.hinted
                  ? "ทำได้หลังดูคำใบ้"
                  : "ทำได้"
                : "ยังไม่มีตัวอย่าง") +
              "</strong> · " +
              esc(item.label) +
              (item.evidence
                ? '<p class="tiny" lang="en">“' + esc(item.evidence) + "”</p>"
                : "")) +
          "</li>",
      )
      .join("") +
    "</ul>" +
    '<div class="smallbox tip"><strong>ลองปรับหนึ่งจุด</strong><p>' +
    esc(r.tip) +
    '</p></div><p class="tiny">วลีสำหรับทวน</p><p class="en" lang="en">' +
    esc(r.phrase) +
    '</p><div class="actions spacer">' +
    button("retry", "ฝึกอีกรอบ", "btn", "repeat") +
    button("fresh", "ลองโจทย์ใหม่", "btn outline", "arrow") +
    '</div><a class="inline textbutton" href="#coach">ลองสนทนาต่อกับ AI ในเครื่อง</a></div></div>';
}
function review(show = false) {
  const d = duePhrases()[0];
  if (!d) {
    navTo("today");
    return;
  }
  main.innerHTML =
    '<div class="practiceWrap">' +
    head("ทวนวลี") +
    '<section class="practice"><span class="tiny">' +
    esc(get(d.row.lesson)?.title) +
    '</span><h2 class="spacer">ลองนึกวลีที่ใช้ในสถานการณ์นี้</h2><p>' +
    esc(get(d.row.lesson)?.mission) +
    "</p>" +
    (show
      ? '<p class="en spacer" lang="en">' +
        esc(d.phrase) +
        "</p>" +
        button("hearphrase", "ฟังวลี", "inline", "sound") +
        '<div class="actions spacer">' +
        button("remember", "นึกได้เอง", "control") +
        button("reviewagain", "ทวนอีกทีพรุ่งนี้", "control") +
        "</div>"
      : button("showphrase", "ดูวลี", "btn spacer")) +
    '<div class="actions spacer">' +
    button("usephrase", "นำไปใช้ในบทสนทนา", "control", "mic") +
    "</div></section></div>";
}
function assessments() {
  main.innerHTML =
    '<div class="practiceWrap"><a class="textbutton back" href="#today">' +
    icon("back") +
    "วันนี้</a>" +
    head("วัดผลด้วยโจทย์ใหม่") +
    '<div class="practice"><p>ทำทั้งสองสถานการณ์โดยปิดคำใบ้ แล้วกลับมาเทียบผลปลายสัปดาห์ 2, 4 และ 8 เมื่อฟังไม่ทัน ขอให้คู่ซ้อมทวนได้เสมอ</p><div class="list spacer">' +
    ["lunch", "qa-update"]
      .map(
        (id) =>
          '<button class="listbtn" data-assess="' +
          id +
          '">' +
          icon("flag") +
          esc(get(id).title) +
          '<span class="go">' +
          icon("go") +
          "</span></button>",
      )
      .join("") +
    "</div></div></div>";
}
function clearArchive() {
  archiveUrls.forEach(URL.revokeObjectURL);
  archiveUrls = [];
}
function getChecks(id) {
  try {
    return JSON.parse(localStorage.getItem("speakroom-check-" + id)) || [];
  } catch {
    return [];
  }
}
async function progress() {
  const token = viewToken;
  clearArchive();
  const spokenDays = new Set(
    log.filter((x) => x.mode !== "typed").map((x) => localDate(x.time)),
  );
  const comparisons = log.filter((x) => x.assessment);
  main.innerHTML =
    head("พัฒนาการของคุณ") +
    '<div class="stats">' +
    [
      [log.length, "รอบที่ฝึก"],
      [spokenDays.size, "วันที่ฝึกเสียง"],
      [comparisons.length, "รอบวัดผล"],
    ]
      .map(
        ([n, t]) =>
          '<div class="stat"><strong>' +
          n +
          "</strong><small>" +
          t +
          "</small></div>",
      )
      .join("") +
    "</div>" +
    '<section class="section"><div class="sectionhead"><h2>ผลการฝึก</h2>' +
    button("assessment", "วัดผลอีกครั้ง", "textbutton", "flag") +
    "</div>" +
    (log.length
      ? log
          .slice(0, 40)
          .map(
            (x) =>
              '<button class="listbtn historyItem" data-history="' +
              esc(x.id) +
              '"><span><strong>' +
              esc(get(x.lesson)?.title || x.lesson) +
              "</strong><small>" +
              esc(localDate(x.time)) +
              " · " +
              (modeName[x.mode] || "") +
              (x.assessment ? " · วัดผล" : "") +
              (x.partial ? " · จบก่อนครบ" : "") +
              '</small></span><span class="go">' +
              icon("go") +
              "</span></button>",
          )
          .join("")
      : '<div class="panel"><h3>ยังไม่มีรอบที่จบ</h3><p>เมื่อฝึกจบ จะกลับมาเทียบสิ่งที่พูดได้ที่นี่</p></div>') +
    '</section><section class="section"><h2>คลิปเสียงที่เก็บไว้</h2><div id="clipArchive" class="spacer"><p class="sub">กำลังอ่านคลิปในเครื่อง…</p></div></section>';
  let clips;
  try {
    clips = await listClips();
  } catch {
    clips = null;
  }
  if (viewToken !== token || currentView !== "progress") return;
  const host = document.querySelector("#clipArchive");
  if (!clips?.length) {
    host.innerHTML =
      '<p class="sub">' +
      (clips ? "คลิปที่คุณเลือกบันทึกจะอยู่บนอุปกรณ์นี้" : "อุปกรณ์นี้ยังเปิดคลังคลิปไม่ได้") +
      "</p>";
    return;
  }
  host.innerHTML = clips
    .map((x) => {
      const url = URL.createObjectURL(x.blob);
      archiveUrls.push(url);
      return (
        '<div class="panel spacer"><strong>' +
        esc(x.label) +
        '</strong><p class="tiny">' +
        esc(localDate(x.time)) +
        '</p><audio controls src="' +
        url +
        '"></audio><button class="control" data-delete="' +
        esc(x.id) +
        '">ลบคลิปนี้</button></div>'
      );
    })
    .join("");
}
function route() {
  ++viewToken;
  const next = location.hash.slice(1) || "today";
  if (disposeCoach) {
    disposeCoach();
    disposeCoach = null;
  }
  if (currentView === "practice" && next !== "practice") {
    pauseClock();
    stopAudio();
    if (session) persist();
  }
  if (next !== "progress") clearArchive();
  currentView = next;
  nav.innerHTML = sections
    .map(
      ([key, i, t]) =>
        '<a href="#' +
        key +
        '" ' +
        (key ===
        (["practice", "assessment", "review", "result"].includes(next)
          ? "today"
          : next)
          ? 'aria-current="page"'
          : "") +
        ">" +
        icon(i) +
        t +
        "</a>",
    )
    .join("");
  if (next === "practice") practice();
  else if (next === "coach") {
    const token = viewToken;
    main.innerHTML = '<p role="status">กำลังเปิดโหมดคุยอิสระ…</p>';
    import("./coach-screen.js")
      .then(({ mountCoach }) => {
        if (viewToken === token)
          disposeCoach = mountCoach(main, get(report?.lesson) || get("lunch"));
      })
      .catch(() => {
        if (viewToken === token)
          main.innerHTML =
            '<p class="notice">เปิดโหมด AI ไม่สำเร็จ</p><a class="control" href="#library">กลับไปที่บทฝึก</a>';
      });
  } else if (next === "library") library();
  else if (next === "progress") progress();
  else if (next === "result") result();
  else if (next === "assessment") assessments();
  else if (next === "review") review();
  else today();
  window.scrollTo(0, 0);
}
async function action(act) {
  if (act === "listen") return playPrompt();
  if (act === "sample" && session && !micState && !pending) {
    const st = session.state,
      l = get(st.id);
    const opening = createSession(l.id);
    const example = opening.example || l.phrases[0];
    const v = ++ttsSerial;
    const heard = await speak(opening.prompt);
    if (v === ttsSerial && currentView === "practice" && heard && example)
      await speak(example);
    if (!heard && v === ttsSerial && currentView === "practice")
      toastOrInline(opening.prompt + " — " + example);
    return;
  }
  if (act === "mic") return capture("auto");
  if (act === "acceptvoice") {
    consent = true;
    return capture("auto");
  }
  if (act === "record") return capture("record");
  if (act === "type") {
    editor = true;
    inputKind = clip ? "manual-voice" : "typed";
    practice();
    document.querySelector("#reply")?.focus();
    return;
  }
  if (act === "hint") {
    if (!session.state.assessment) {
      hintLevel = Math.min(2, hintLevel + 1);
      session.hintCount++;
      if (!session.hintsByTurn.includes(session.state.turn))
        session.hintsByTurn.push(session.state.turn);
      persist();
      practice();
    }
    return;
  }
  if (act === "cloud") {
    useCloud = !useCloud;
    practice();
    return;
  }
  if (act === "solo") {
    soloAdvance();
    return;
  }
  if (act === "saveclip") {
    if (!clip || clipStored) return;
    const b = clip;
    try {
      await saveClip(b, get(session.state.id).title);
      if (clip === b) {
        clipStored = true;
        practice();
      }
      toast("เก็บคลิปในเครื่องแล้ว");
    } catch (e) {
      toast(e.message || "เก็บคลิปไม่ได้");
    }
    return;
  }
  if (act === "finish") {
    finish();
    return;
  }
  if (act === "resume") {
    if (!session) session = readDraft();
    navTo("practice");
    return;
  }
  if (act === "retry") {
    newSession(report.lesson, false, report.variant);
    return;
  }
  if (act === "fresh") {
    newSession(report.lesson, true, report.variant + 1);
    return;
  }
  if (act === "assessment" || act === "review") {
    navTo(act);
    return;
  }
  if (act === "remember" || act === "reviewagain") {
    markReview(act === "remember");
    return;
  }
  if (act === "showphrase") {
    review(true);
    return;
  }
  if (act === "hearphrase") {
    const d = duePhrases()[0];
    if (d) await speak(d.phrase);
    return;
  }
  if (act === "usephrase") {
    const d = duePhrases()[0];
    if (d) newSession(d.row.lesson);
    return;
  }
}
main.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const a = b.dataset;
  if (a.start) {
    newSession(a.start);
    return;
  }
  if (a.assess) {
    newSession(a.assess, true);
    return;
  }
  if (a.filter) {
    filter = a.filter;
    library();
    return;
  }
  if (a.history) {
    report = log.find((x) => x.id === a.history);
    if (report) {
      report.checked = getChecks(report.id);
      navTo("result");
    }
    return;
  }
  if (a.delete) {
    if (!confirm("ลบคลิปนี้ออกจากอุปกรณ์?")) return;
    try {
      await deleteClip(a.delete);
      progress();
    } catch {
      toast("ลบคลิปไม่ได้");
    }
    return;
  }
  if (a.act) await action(a.act);
});
main.addEventListener("submit", (e) => {
  if (e.target.id === "replyForm") {
    e.preventDefault();
    sendReply();
  }
});
main.addEventListener("input", (e) => {
  if (e.target.id === "reply") answer = e.target.value;
});
main.addEventListener("change", (e) => {
  const value = e.target.dataset.check;
  if (value !== undefined && report) {
    const i = Number(value);
    report.checked = (report.checked || []).filter((n) => n !== i);
    if (e.target.checked) report.checked.push(i);
    try {
      localStorage.setItem(
        "speakroom-check-" + report.id,
        JSON.stringify(report.checked),
      );
    } catch {
      toast("เก็บผลเช็กในเครื่องไม่ได้");
    }
  }
});
window.addEventListener("hashchange", route);
window.addEventListener("pagehide", () => {
  if (session) persist();
});
route();
// GitHub Pages serves static files. Probe the opt-in Worker only on deployments that run it.
if (!location.hostname.endsWith("github.io") && location.port !== "4173")
  fetch("./api/coach", { headers: { Accept: "application/json" } })
    .then((res) => (res.ok ? res.json() : null))
    .then((v) => {
      cloudReady = v?.available === true;
    })
    .catch(() => {});
