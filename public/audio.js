import { voicePrompts } from "./voice-prompts.js";

let activeSpeech;
let activeVoice;
let clipPlayer;
let preferRecorder = false;

export function stopSpeaking() {
  activeSpeech?.cancel();
}

export function speak(text, onEnd) {
  stopSpeaking();
  if (!text || activeVoice) {
    onEnd?.(false);
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    const clip = Object.hasOwn(voicePrompts, text) ? voicePrompts[text] : null;
    let line;
    let timer;
    let playingClip = false;
    const controls = { cancel: () => finish(false) };
    activeSpeech = controls;

    function stopNative() {
      if (!line) return;
      line.onstart = line.onend = line.onerror = null;
      line = null;
      synth.cancel();
    }
    function finish(played) {
      if (activeSpeech !== controls) return;
      activeSpeech = null;
      clearTimeout(timer);
      stopNative();
      if (playingClip) {
        clipPlayer.onended = clipPlayer.onerror = null;
        clipPlayer.pause();
      }
      resolve(played);
      onEnd?.(played);
    }
    function startClip() {
      if (activeSpeech !== controls || playingClip) return;
      clearTimeout(timer);
      stopNative();
      if (!clip) {
        finish(false);
        return;
      }
      playingClip = true;
      // Reuse the player so a mobile browser can retain playback permission
      // granted by the learner's initial tap.
      clipPlayer ??= new Audio();
      clipPlayer.src = new URL(
        "./voices/" + clip + ".m4a",
        import.meta.url,
      ).href;
      clipPlayer.onended = () => finish(true);
      clipPlayer.onerror = () => finish(false);
      timer = setTimeout(() => finish(false), 20000);
      clipPlayer.play().catch(() => finish(false));
    }

    const voices = synth?.getVoices() || [];
    const voice =
      voices.find((v) => /^en[-_]US$/i.test(v.lang)) ||
      voices.find((v) => /^en[-_]/i.test(v.lang));
    if (!synth || !window.SpeechSynthesisUtterance || (!voice && clip)) {
      startClip();
      return;
    }
    try {
      line = new SpeechSynthesisUtterance(text);
      if (voice) line.voice = voice;
      line.lang = voice?.lang || "en-US";
      line.rate = 0.9;
      line.onend = () => finish(true);
      line.onerror = startClip;
      line.onstart = () => {
        clearTimeout(timer);
        timer = setTimeout(startClip, Math.max(9000, text.length * 160));
      };
      timer = setTimeout(startClip, 1800);
      synth.speak(line);
    } catch {
      startClip();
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
