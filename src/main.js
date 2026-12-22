import { AmbientScore } from "./audio.js";
import { CATALOGUE } from "./catalogue.js";
import { GlowExperience } from "./scene.js";
import { SETTINGS } from "./settings.js";

const $ = (selector) => document.querySelector(selector);
const invitation = $("#invitation");
const yesButton = $("#yesButton");
const journeyHud = $("#journeyHud");
const soundControls = $("#soundControls");
const journeyLabel = $("#journeyLabel");
const universeHud = $("#universeHud");
const starPanel = $("#starPanel");
const heartName = $("#heartName");
const starTitle = $("#starTitle");
const closePanel = $("#closePanel");
const toast = $("#toast");
const transitionWash = $("#transitionWash");
const fallbackMessage = $("#fallbackMessage");
const foundCount = $("#foundCount");
const totalCount = $("#totalCount");
const motionButton = $("#motionButton");
const audioButton = $("#audioButton");
const volumeSlider = $("#volumeSlider");
const canvas = $("#world");
const DISCOVERED_KEY = "saishas-glow-discovered-v1";
const HEART_KEY = "saishas-glow-heart-discovered-v1";

totalCount.textContent = String(CATALOGUE.length);
volumeSlider.value = String(Math.round(SETTINGS.audio.initialVolume * 100));

function readDiscoveries() {
  try {
    const parsed = JSON.parse(localStorage.getItem(DISCOVERED_KEY) || "[]");
    const allowed = new Set(CATALOGUE.map((item) => item.id));
    return new Set(Array.isArray(parsed) ? parsed.filter((id) => allowed.has(id)) : []);
  } catch {
    return new Set();
  }
}

const discovered = readDiscoveries();
foundCount.textContent = String(discovered.size);
const score = new AmbientScore(SETTINGS.audio.initialVolume);
let experience;
let toastTimer;
let motionActive = false;
let pointerStart = null;
let pinchStart = null;
const activePointers = new Map();

function showToast(message) {
  toast.textContent = message;
  toast.classList.remove("is-hidden");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.add("is-hidden"), 2600);
}

function syncMuteButton() {
  audioButton.textContent = score.muted ? "♪" : "♫";
  audioButton.setAttribute("aria-label", score.muted ? "Unmute soundtrack" : "Mute soundtrack");
  audioButton.title = score.muted ? "Unmute soundtrack" : "Mute soundtrack";
}

function closeStarPanel() {
  starPanel.classList.add("is-hidden");
  starPanel.classList.remove("heart-panel");
  starPanel.setAttribute("aria-label", "Discovered star");
  heartName.classList.add("is-hidden");
  starTitle.textContent = "";
  canvas.focus({ preventScroll: true });
}

function openHeartPanel() {
  try { localStorage.setItem(HEART_KEY, "1"); } catch { /* Private browsing can disable persistence. */ }
  starTitle.textContent = SETTINGS.dedication;
  starPanel.setAttribute("aria-label", "Personal message for Saisha");
  heartName.classList.remove("is-hidden");
  starPanel.classList.add("heart-panel");
  starPanel.classList.remove("is-hidden");
  closePanel.focus({ preventScroll: true });
}

function openPersonalPanel(item) {
  experience.pulseStar(item.id);
  if (!discovered.has(item.id)) {
    discovered.add(item.id);
    try { localStorage.setItem(DISCOVERED_KEY, JSON.stringify([...discovered])); } catch { /* The current session still tracks discoveries. */ }
    foundCount.textContent = String(discovered.size);
  }
  starPanel.classList.remove("heart-panel");
  starPanel.setAttribute("aria-label", "Discovered star");
  heartName.classList.add("is-hidden");
  starTitle.textContent = item.title;
  starPanel.classList.remove("is-hidden");
  closePanel.focus({ preventScroll: true });
}

function handlePhase(phase) {
  if (phase === "boarding") {
    invitation.classList.add("leaving");
    journeyLabel.textContent = "The doorway opens";
    journeyHud.classList.remove("is-hidden");
    soundControls.classList.remove("is-hidden");
    score.start();
    score.setJourneyMood(0.22);
  } else if (phase === "cinematic") {
    score.setJourneyMood(0.56);
    journeyLabel.textContent = "A little farther";
  } else if (phase === "universe") {
    score.setJourneyMood(0.94);
    journeyHud.classList.add("is-hidden");
    universeHud.classList.remove("is-hidden");
    transitionWash.classList.add("active");
    window.setTimeout(() => transitionWash.classList.remove("active"), 720);
    canvas.focus({ preventScroll: true });
  }
}

try {
  experience = new GlowExperience(canvas, handlePhase);
  canvas.tabIndex = 0;
  canvas.focus({ preventScroll: true });
} catch (error) {
  console.error("Saisha’s Glow could not start its 3D scene", error);
  invitation.classList.add("is-hidden");
  fallbackMessage.textContent = "The 3D scene could not start in this browser. Try a current Safari, Chrome, or Edge browser with WebGL enabled.";
  fallbackMessage.classList.remove("is-hidden");
}

// This attempts the original synthesized ambient score on load. Browser audio
// policies can keep it silent until the visitor presses YES.
score.start();
syncMuteButton();

yesButton.addEventListener("click", () => {
  if (!experience) return;
  score.start();
  experience.beginBoarding();
  yesButton.disabled = true;
});

closePanel.addEventListener("click", closeStarPanel);
window.addEventListener("glow:escape", closeStarPanel);
audioButton.addEventListener("click", () => {
  const muted = score.toggleMute();
  syncMuteButton();
  if (muted) showToast("Soundtrack muted");
});
volumeSlider.addEventListener("input", (event) => score.setVolume(Number(event.currentTarget.value) / 100));

function handleMotion(event) {
  experience?.handleDeviceOrientation(event);
}

async function toggleMotion() {
  if (!experience) return;
  if (motionActive) {
    window.removeEventListener("deviceorientation", handleMotion);
    motionActive = false;
    experience.setMotionEnabled(false);
    motionButton.setAttribute("aria-pressed", "false");
    motionButton.textContent = "Motion";
    return;
  }
  if (!("DeviceOrientationEvent" in window)) {
    showToast("Motion look is unavailable here; drag remains ready.");
    return;
  }
  try {
    const orientation = window.DeviceOrientationEvent;
    if (typeof orientation.requestPermission === "function") {
      const permission = await orientation.requestPermission();
      if (permission !== "granted") {
        showToast("Motion permission was not granted; drag remains ready.");
        return;
      }
    }
    experience.setMotionEnabled(true);
    window.addEventListener("deviceorientation", handleMotion, { passive: true });
    motionActive = true;
    motionButton.setAttribute("aria-pressed", "true");
    motionButton.textContent = "Motion on";
    showToast("Turn the phone to look around. Drag still works too.");
  } catch {
    showToast("Motion look is unavailable; drag remains ready.");
  }
}

motionButton.addEventListener("click", toggleMotion);

canvas.addEventListener("pointerdown", (event) => {
  canvas.setPointerCapture(event.pointerId);
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY });
  if (activePointers.size === 1) pointerStart = { x: event.clientX, y: event.clientY, moved: 0, pointerId: event.pointerId };
  if (activePointers.size === 2) {
    const points = [...activePointers.values()];
    pinchStart = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
    pointerStart = null;
  }
});

canvas.addEventListener("pointermove", (event) => {
  const pointer = activePointers.get(event.pointerId);
  if (!pointer) return;
  const dx = event.clientX - pointer.lastX;
  const dy = event.clientY - pointer.lastY;
  pointer.lastX = event.clientX;
  pointer.lastY = event.clientY;
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  if (activePointers.size >= 2) {
    const points = [...activePointers.values()];
    const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
    if (pinchStart != null && Math.abs(distance - pinchStart) > 1.5) {
      experience?.zoom((pinchStart - distance) * 0.055);
      pinchStart = distance;
    }
    return;
  }
  if (pointerStart) {
    pointerStart.moved += Math.abs(dx) + Math.abs(dy);
    if (pointerStart.moved > 2) experience?.look(dx, dy, event.pointerType === "touch" ? 0.0042 : 0.003);
  }
});

function finishPointer(event) {
  const pointer = activePointers.get(event.pointerId);
  if (!pointer) return;
  const wasSingle = activePointers.size === 1;
  const tap = wasSingle && pointerStart && pointerStart.pointerId === event.pointerId && pointerStart.moved < 10;
  activePointers.delete(event.pointerId);
  if (tap && experience?.phase === "universe" && !starPanel.classList.contains("is-hidden")) closeStarPanel();
  else if (tap && experience?.phase === "universe") {
    const selected = experience.pick(event.clientX, event.clientY);
    if (selected?.type === "heart") openHeartPanel();
    else if (selected?.type === "personal") openPersonalPanel(selected.item);
  }
  if (activePointers.size < 2) pinchStart = null;
  if (activePointers.size === 0) pointerStart = null;
}

canvas.addEventListener("pointerup", finishPointer);
canvas.addEventListener("pointercancel", finishPointer);
canvas.addEventListener("lostpointercapture", finishPointer);
canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  experience?.zoom(Math.sign(event.deltaY) * 2.2);
}, { passive: false });

document.addEventListener("visibilitychange", () => {
  if (document.hidden && score.context?.state === "running") score.context.suspend();
  else if (!document.hidden && score.started) score.start();
});

window.addEventListener("pagehide", () => {
  if (motionActive) window.removeEventListener("deviceorientation", handleMotion);
  experience?.dispose();
  score.dispose();
}, { once: true });
