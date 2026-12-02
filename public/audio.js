let activeSpeech;
let activeVoice;
let preferRecorder = false;

export function stopSpeaking() {
  if (activeSpeech) {
    const finish = activeSpeech;
    finish(false);
    window.speechSynthesis.cancel();
  }
}

export function speak(text, onEnd) {
  stopSpeaking();
  const synth = window.speechSynthesis;
  if (!text || activeVoice || !synth || !window.SpeechSynthesisUtterance) {
    onEnd?.(false);
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    const line = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices();
    line.voice =
      voices.find((voice) => /^en[-_]US$/i.test(voice.lang)) ||
      voices.find((voice) => /^en\b/i.test(voice.lang)) ||
      null;
    line.lang = line.voice?.lang || "en-US";
    line.rate = 0.9;

    function finish(played) {
      if (activeSpeech !== finish) return;
      activeSpeech = null;
      clearTimeout(timer);
      line.onend = line.onerror = null;
      resolve(played);
      onEnd?.(played);
    }
    activeSpeech = finish;
    const timer = setTimeout(stopSpeaking, Math.max(12000, text.length * 150));
    line.onend = () => finish(true);
    line.onerror = () => finish(false);
    try {
      synth.speak(line);
    } catch {
      finish(false);
    }
  });
}

export function cancelVoice() {
  activeVoice?.cancel();
}

function captureMessage(code) {
  if (["not-allowed", "NotAllowedError", "SecurityError"].includes(code)) {
    return "ยังใช้ไมโครโฟนไม่ได้ เปิดสิทธิ์ไมโครโฟนให้เว็บนี้ในการตั้งค่าของเบราว์เซอร์ แล้วลองอีกครั้ง";
  }
  if (["audio-capture", "NotFoundError", "NotReadableError"].includes(code)) {
    return "เปิดไมโครโฟนไม่สำเร็จ ลองปิดแอปที่ใช้ไมค์ ตรวจอุปกรณ์ แล้วกดพูดใหม่";
  }
  if (code === "no-speech") return "ยังจับคำพูดไม่ได้ ลองพูดใกล้ไมค์แล้วกดหยุดเมื่อพูดจบ";
  if (code === "timeout") return "ไมโครโฟนยังไม่ตอบสนอง ตรวจสิทธิ์ไมค์แล้วกดพูดอีกครั้ง";
  if (code === "aborted") return "เสียงถูกขัดจังหวะ กดพูดใหม่ได้เลย";
  return "ถอดเสียงไม่ได้ในรอบนี้ ลองอัดเสียงอีกครั้งหรือพิมพ์คำตอบ";
}

// Keep recognition and audio recording in separate sessions: mobile devices can
// yield the microphone to just one consumer. Recording also works without STT.
export async function startVoice({
  mode = "auto",
  onState,
  onTranscript,
  onRecording,
  onError,
} = {}) {
  cancelVoice();
  stopSpeaking();
  let stream;
  let recorder;
  let recognition;
  let timer;
  let stopping = false;

  const controls = { stop, cancel: () => finish() };
  activeVoice = controls;
  const current = () => activeVoice === controls;
  const canRecord = Boolean(
    navigator.mediaDevices?.getUserMedia && window.MediaRecorder,
  );
  const Recognizer = window.SpeechRecognition || window.webkitSpeechRecognition;

  function countdown(ms, action) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (current()) action();
    }, ms);
  }
  function finish(notify) {
    if (!current()) return;
    activeVoice = null;
    clearTimeout(timer);
    if (recognition) {
      recognition.onstart =
        recognition.onresult =
        recognition.onerror =
        recognition.onend =
          null;
      try {
        recognition.abort();
      } catch {
        /* Already ended. */
      }
    }
    if (recorder) {
      recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
      if (recorder.state !== "inactive") recorder.stop();
    }
    stream?.getTracks().forEach((track) => track.stop());
    try {
      notify?.();
    } finally {
      onState?.("done");
    }
  }
  function fail(message) {
    finish(() => onError?.(message));
  }
  function stop() {
    if (!current() || stopping) return;
    stopping = true;
    countdown(4000, () => {
      if (recognition && canRecord) preferRecorder = true;
      fail(captureMessage("timeout"));
    });
    try {
      if (recorder?.state === "recording") recorder.stop();
      else if (recognition) recognition.stop();
      else finish();
    } catch {
      fail(captureMessage("aborted"));
    }
  }

  async function record() {
    try {
      const requested = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      if (!current()) {
        requested.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = requested;
      recorder = new MediaRecorder(stream);
      const chunks = [];
      recorder.ondataavailable = (event) => {
        if (current() && event.data.size) chunks.push(event.data);
      };
      recorder.onerror = (event) => fail(captureMessage(event.error?.name));
      recorder.onstop = () => {
        if (!current()) return;
        if (!chunks.length) return fail("เสียงที่อัดว่างเปล่า ลองกดพูดอีกครั้ง");
        const clip = new Blob(chunks, {
          type: recorder.mimeType || chunks[0].type,
        });
        finish(() => onRecording?.(clip));
      };
      recorder.start();
      countdown(60000, stop);
      onState?.("recording");
    } catch (error) {
      fail(captureMessage(error.name));
    }
  }

  function recognize() {
    recognition = new Recognizer();
    recognition.lang = "en-US";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onstart = () => {
      if (!current() || stopping) return;
      countdown(60000, stop);
      onState?.("listening");
    };
    recognition.onresult = (event) => {
      if (!current()) return;
      const words = Array.from(event.results)
        .filter((result) => result.isFinal)
        .map((result) => result[0].transcript.trim())
        .filter(Boolean)
        .join(" ");
      if (words) finish(() => onTranscript?.(words));
    };
    recognition.onerror = (event) => {
      if (
        canRecord &&
        [
          "service-not-allowed",
          "network",
          "language-not-supported",
          "audio-capture",
          "not-allowed",
        ].includes(event.error)
      ) {
        preferRecorder = true;
      }
      fail(captureMessage(event.error));
    };
    recognition.onend = () => fail(captureMessage("no-speech"));
    recognition.start();
  }

  onState?.("starting");
  countdown(30000, () => {
    if (recognition && canRecord) preferRecorder = true;
    fail(captureMessage("timeout"));
  });
  if (!window.isSecureContext) {
    fail("ไมโครโฟนต้องใช้การเชื่อมต่อที่ปลอดภัย เปิดเว็บจากลิงก์ HTTPS แล้วลองอีกครั้ง");
  } else if (mode !== "record" && Recognizer && !preferRecorder) {
    try {
      recognize();
    } catch (error) {
      if (canRecord) preferRecorder = true;
      fail(captureMessage(error.name));
    }
  } else if (canRecord) {
    record();
  } else {
    fail(
      "เบราว์เซอร์นี้ใช้ไมโครโฟนกับเว็บไม่ได้ ลองเปิดใน Safari หรือ Chrome โดยตรง หรือพิมพ์คำตอบ",
    );
  }
  return controls;
}

window.addEventListener("pagehide", () => {
  cancelVoice();
  stopSpeaking();
});
