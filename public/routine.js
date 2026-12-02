// A practice clock measures time with the lesson visible and stops when the learner leaves.
const key = "speakroom-routine";
let lastTick = 0;
const day = () => new Date().toLocaleDateString("en-CA");
const empty = () => ({ day: day(), seconds: 0 });
function read() {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v?.day === day() ? v : empty();
  } catch {
    return empty();
  }
}
let clock = read();
function tick() {
  const now = Date.now();
  if (clock.day !== day()) clock = empty();
  if (lastTick) clock.seconds += Math.min((now - lastTick) / 1000, 2);
  lastTick = now;
}
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(clock));
  } catch {}
}
export function pauseClock() {
  if (lastTick) {
    tick();
    lastTick = 0;
    save();
  }
}
export function elapsed() {
  return Math.floor(clock.seconds);
}
export function startClock() {
  if (!lastTick) {
    clock = read();
    lastTick = Date.now();
  }
}
window.setInterval(() => {
  if (
    document.hidden ||
    !["#practice", "#review", "#result"].includes(location.hash)
  ) {
    pauseClock();
    return;
  }
  if (!lastTick) startClock();
  tick();
  if (Math.floor(clock.seconds) % 5 === 0) save();
  const e = document.querySelector("[data-elapsed]");
  if (e)
    e.textContent =
      Math.floor(clock.seconds / 60) +
      ":" +
      String(Math.floor(clock.seconds % 60)).padStart(2, "0");
}, 1000);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pauseClock();
});
window.addEventListener("pagehide", pauseClock);
