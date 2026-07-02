/**
 * JARVIS AI OS — Focus Engine
 * Pomodoro timer, ambient sounds, and focus mode management.
 */

import { formatTimer } from "./utils.js";
import * as State from "./state.js";
import * as Notifications from "./notifications.js";

let timerInterval = null;

/**
 * Initialize Focus Engine UI bindings.
 */
export function init() {
  bindControls();
  renderTimer();
  renderAmbientSounds();
  
  State.subscribe("pomodoro", () => renderTimer());
  State.subscribe("focusActive", (active) => {
    document.body.classList.toggle("focus-mode-active", active);
  });
}

// ─── Timer Controls ───

function bindControls() {
  const startBtn = document.getElementById("focus-start");
  const pauseBtn = document.getElementById("focus-pause");
  const resetBtn = document.getElementById("focus-reset");
  const skipBtn = document.getElementById("focus-skip");

  if (startBtn) startBtn.addEventListener("click", startTimer);
  if (pauseBtn) pauseBtn.addEventListener("click", pauseTimer);
  if (resetBtn) resetBtn.addEventListener("click", resetTimer);
  if (skipBtn) skipBtn.addEventListener("click", skipSession);
}

/**
 * Start the Pomodoro timer.
 */
export function startTimer() {
  const pom = State.get("pomodoro");
  if (pom.active && !pom.paused) return;

  State.update("pomodoro", { active: true, paused: false });
  State.set("focusActive", true);

  Notifications.info("Focus Mode", `${pom.mode === "work" ? "Work" : "Break"} session started.`);

  timerInterval = setInterval(() => {
    const p = State.get("pomodoro");
    if (p.remaining <= 0) {
      completeSession();
      return;
    }
    State.update("pomodoro", { remaining: p.remaining - 1 });
  }, 1000);
}

/**
 * Pause the timer.
 */
export function pauseTimer() {
  clearInterval(timerInterval);
  State.update("pomodoro", { paused: true });
}

/**
 * Reset the timer to current mode's duration.
 */
export function resetTimer() {
  clearInterval(timerInterval);
  const p = State.get("pomodoro");
  const duration = getDurationForMode(p.mode);
  State.update("pomodoro", {
    active: false,
    paused: false,
    remaining: duration,
    duration: duration,
  });
  State.set("focusActive", false);
}

/**
 * Skip to the next session.
 */
export function skipSession() {
  clearInterval(timerInterval);
  completeSession();
}

/**
 * Complete current session and transition to next.
 */
function completeSession() {
  clearInterval(timerInterval);
  const p = State.get("pomodoro");

  if (p.mode === "work") {
    const sessions = p.sessionsCompleted + 1;
    const nextMode = sessions % p.sessionsBeforeLongBreak === 0 ? "longBreak" : "break";
    const duration = getDurationForMode(nextMode);

    State.update("pomodoro", {
      mode: nextMode,
      remaining: duration,
      duration: duration,
      sessionsCompleted: sessions,
      active: false,
      paused: false,
    });

    Notifications.success(
      "Session Complete",
      `Work session #${sessions} done! Time for a ${nextMode === "longBreak" ? "long " : ""}break.`
    );
  } else {
    const duration = getDurationForMode("work");
    State.update("pomodoro", {
      mode: "work",
      remaining: duration,
      duration: duration,
      active: false,
      paused: false,
    });

    Notifications.info("Break Over", "Ready to start your next work session?");
    State.set("focusActive", false);
  }
}

function getDurationForMode(mode) {
  const p = State.get("pomodoro");
  if (mode === "work") return p.workDuration;
  if (mode === "break") return p.breakDuration;
  return p.longBreakDuration;
}

// ─── Timer Rendering ───

function renderTimer() {
  const p = State.get("pomodoro");
  const timerDisplay = document.getElementById("focus-timer-display");
  const timerLabel = document.getElementById("focus-timer-label");
  const timerRing = document.getElementById("focus-timer-ring-fill");
  const sessionCount = document.getElementById("focus-session-count");

  if (timerDisplay) timerDisplay.textContent = formatTimer(p.remaining);
  if (timerLabel) {
    const labels = { work: "FOCUS", break: "BREAK", longBreak: "LONG BREAK" };
    timerLabel.textContent = labels[p.mode] || "FOCUS";
  }
  if (sessionCount) sessionCount.textContent = `Session ${p.sessionsCompleted + 1}`;

  if (timerRing) {
    const circumference = 2 * Math.PI * 90;
    const pct = p.duration > 0 ? p.remaining / p.duration : 1;
    const offset = circumference * (1 - pct);
    timerRing.style.strokeDasharray = circumference;
    timerRing.style.strokeDashoffset = offset;
  }

  // Update button states
  const startBtn = document.getElementById("focus-start");
  const pauseBtn = document.getElementById("focus-pause");
  if (startBtn && pauseBtn) {
    startBtn.style.display = p.active && !p.paused ? "none" : "";
    pauseBtn.style.display = p.active && !p.paused ? "" : "none";
  }
}

// ─── Ambient Sounds ───

const ambientAudioSources = {
  rain: "https://cdn.freesound.org/previews/531/531947_6526053-lq.mp3",
  thunder: "https://cdn.freesound.org/previews/401/401275_7672857-lq.mp3",
  forest: "https://cdn.freesound.org/previews/462/462481_2160440-lq.mp3",
  fireplace: "https://cdn.freesound.org/previews/368/368996_4397472-lq.mp3",
  cafe: "https://cdn.freesound.org/previews/434/434890_4397472-lq.mp3",
  whitenoise: null, // Generated procedurally
};

let ambientAudio = null;
let noiseNode = null;

function renderAmbientSounds() {
  const container = document.getElementById("ambient-sounds");
  if (!container) return;

  const sounds = [
    { id: "rain", icon: "🌧️", label: "Rain" },
    { id: "thunder", icon: "⛈️", label: "Thunder" },
    { id: "forest", icon: "🌲", label: "Forest" },
    { id: "fireplace", icon: "🔥", label: "Fire" },
    { id: "cafe", icon: "☕", label: "Café" },
    { id: "whitenoise", icon: "〰️", label: "White Noise" },
  ];

  container.innerHTML = sounds
    .map(
      (s) => `
    <button class="ambient-btn" data-sound="${s.id}" id="ambient-${s.id}" aria-label="Play ${s.label}">
      <span class="ambient-icon">${s.icon}</span>
      <span class="ambient-label">${s.label}</span>
    </button>
  `
    )
    .join("");

  container.querySelectorAll(".ambient-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const soundId = btn.dataset.sound;
      const current = State.get("preferences").ambientSound;
      if (current === soundId) {
        stopAmbient();
        State.update("preferences", { ambientSound: "none" });
        btn.classList.remove("ambient-active");
      } else {
        container.querySelectorAll(".ambient-btn").forEach((b) => b.classList.remove("ambient-active"));
        playAmbient(soundId);
        State.update("preferences", { ambientSound: soundId });
        btn.classList.add("ambient-active");
      }
    });
  });
}

function playAmbient(soundId) {
  stopAmbient();

  if (soundId === "whitenoise") {
    playWhiteNoise();
    return;
  }

  const src = ambientAudioSources[soundId];
  if (!src) return;

  ambientAudio = new Audio(src);
  ambientAudio.loop = true;
  ambientAudio.volume = State.get("preferences").ambientVolume;
  ambientAudio.play().catch(() => {});
}

function playWhiteNoise() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const bufferSize = 2 * ctx.sampleRate;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseNode = ctx.createBufferSource();
    noiseNode.buffer = buffer;
    noiseNode.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = State.get("preferences").ambientVolume * 0.3;
    noiseNode.connect(gain);
    gain.connect(ctx.destination);
    noiseNode.start();
    noiseNode._ctx = ctx;
  } catch (e) {
    console.warn("[JARVIS Focus] White noise failed:", e);
  }
}

function stopAmbient() {
  if (ambientAudio) {
    ambientAudio.pause();
    ambientAudio.src = "";
    ambientAudio = null;
  }
  if (noiseNode) {
    noiseNode.stop();
    if (noiseNode._ctx) noiseNode._ctx.close().catch(() => {});
    noiseNode = null;
  }
}

/**
 * Cleanup.
 */
export function destroy() {
  clearInterval(timerInterval);
  stopAmbient();
}
