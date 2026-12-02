import { cancelVoice, speak, startVoice, stopSpeaking } from "./audio.js";
import { createSession } from "./lessons.js";
import { localCoachDownload, startLocalCoach } from "./local-coach.js";

export function mountCoach(host, lesson) {
  const start = createSession(lesson.id);
  const opening = start.prompt;
  const messages = [{ role: "assistant", content: opening }];
  const controller = new AbortController();
  let model,
    microphone,
    requesting = false,
    recording = false;
  const active = () => !controller.signal.aborted;
  host.innerHTML =
    '<div class="practiceWrap"><a class="textbutton back" href="#library">← กลับไปที่บทฝึก</a><h1>คุยอิสระกับ AI</h1><section class="practice"><h3 id="coachTopic"></h3><p id="downloadInfo"></p><div class="actions spacer" id="coachInit"><button type="button" class="btn" id="loadModel">เปิดคู่ซ้อมในเครื่อง</button></div><p class="modeNote" role="status" id="coachStatus"></p><div id="chatArea" hidden><p class="tiny">รอบซ้อมอิสระ · ไม่มีคะแนน</p><div id="chatLog" aria-live="polite"></div><button type="button" class="control" id="repeatLine">ฟังอีกครั้ง</button><form class="spacer" id="freeReply"><label for="freeText">คำตอบของคุณ</label><textarea id="freeText" class="input" lang="en" maxlength="400" required></textarea><div class="actions"><button type="button" class="control" id="freeMic">กดเพื่อพูด</button><button type="submit" class="btn" id="freeSend">ส่งคำตอบ</button></div><p class="modeNote">เมื่อกดไมค์ เบราว์เซอร์อาจใช้บริการถอดเสียงของ Apple หรือ Google ตรวจข้อความก่อนกดส่ง</p></form></div><div class="spacer"><a href="#library">กลับไปฝึกด้วยบทสนทนาที่เตรียมไว้</a></div></section></div>';
  const find = (s) => host.querySelector(s);
  const status = find("#coachStatus"),
    input = find("#freeText"),
    mic = find("#freeMic"),
    submit = find("#freeSend");
  find("#coachTopic").textContent = lesson.title;
  find("#downloadInfo").textContent = localCoachDownload;
  function append(m) {
    const bubble = document.createElement("div");
    bubble.className = m.role === "assistant" ? "promptCard" : "usertext";
    const name = document.createElement("small");
    name.textContent = m.role === "assistant" ? "คู่ซ้อม AI" : "คุณ";
    const p = document.createElement("p");
    p.lang = "en";
    p.textContent = m.content;
    bubble.append(name, p);
    find("#chatLog").append(bubble);
  }
  function setBusy(value) {
    requesting = value;
    input.disabled = submit.disabled = mic.disabled = value;
  }
  find("#loadModel").onclick = async () => {
    const b = find("#loadModel");
    b.disabled = true;
    status.textContent = "กำลังเตรียมคู่ซ้อม…";
    try {
      const loaded = await startLocalCoach({
        signal: controller.signal,
        onProgress: (text) => {
          if (active()) status.textContent = text;
        },
      });
      if (!active()) {
        loaded.close();
        return;
      }
      model = loaded;
      find("#coachInit").hidden = true;
      find("#downloadInfo").hidden = true;
      find("#chatArea").hidden = false;
      status.textContent = "คู่ซ้อมพร้อมแล้ว";
      if (!find("#chatLog").children.length) append(messages[0]);
      await speak(
        messages.filter((m) => m.role === "assistant").at(-1).content,
      );
    } catch (e) {
      if (active()) {
        status.textContent =
          e.message || "เปิดคู่ซ้อมบนอุปกรณ์นี้ไม่ได้ กลับไปใช้บทสนทนาที่เตรียมไว้ได้";
        b.disabled = false;
      }
    }
  };
  find("#repeatLine").onclick = () => {
    if (!recording)
      speak(messages.filter((m) => m.role === "assistant").at(-1).content);
  };
  mic.onclick = async () => {
    if (recording) {
      if (microphone) microphone.stop();
      else cancelVoice();
      return;
    }
    if (requesting || !model) return;
    if (!(window.SpeechRecognition || window.webkitSpeechRecognition)) {
      status.textContent =
        "เบราว์เซอร์นี้ยังถอดเสียงไม่ได้ ใช้ไมค์บนแป้นพิมพ์ภาษาอังกฤษหรือพิมพ์ตอบได้";
      input.focus();
      return;
    }
    microphone = await startVoice({
      onState: (s) => {
        if (!active()) return;
        recording = s !== "done";
        mic.textContent = recording ? "หยุดฟัง" : "กดเพื่อพูด";
        submit.disabled = recording;
      },
      onTranscript: (t) => {
        if (active()) {
          input.value = t;
          status.textContent = "ตรวจคำที่ถอดได้ แล้วกดส่ง";
        }
      },
      onError: (m) => {
        if (active()) status.textContent = m;
      },
      onRecording: () => {
        if (active())
          status.textContent = "ถอดเสียงไม่สำเร็จ ใช้ไมค์บนแป้นพิมพ์หรือพิมพ์ตอบได้";
      },
    });
  };
  find("#freeReply").onsubmit = async (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!model || requesting || recording || !text) return;
    setBusy(true);
    stopSpeaking();
    status.textContent = "คู่ซ้อมกำลังคิด…";
    const user = { role: "user", content: text };
    try {
      const response = await model.reply({
        topic: lesson.englishTitle,
        messages: [...messages, user],
      });
      if (!active()) return;
      const ai = { role: "assistant", content: response };
      messages.push(user, ai);
      append(user);
      append(ai);
      input.value = "";
      status.textContent = "";
      speak(response);
      find("#freeReply").scrollIntoView({ block: "nearest" });
    } catch (e) {
      if (active()) {
        model?.close();
        model = null;
        find("#coachInit").hidden = false;
        find("#loadModel").disabled = false;
        find("#loadModel").textContent = "เปิดคู่ซ้อมอีกครั้ง";
        find("#chatArea").hidden = true;
        status.textContent =
          e.message || "คู่ซ้อมยังตอบไม่ได้ ลองเปิดใหม่หรือกลับไปฝึกบทสนทนา";
      }
    } finally {
      if (active()) setBusy(false);
    }
  };
  return () => {
    controller.abort();
    model?.close();
    cancelVoice();
    stopSpeaking();
  };
}
