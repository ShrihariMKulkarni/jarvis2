/**
 * JARVIS AI OS — Dashboard Module
 * Real-time dashboard widgets: clock, weather, system stats, calendar, goals.
 * System stats now use real browser APIs where available.
 */

import { formatTime, formatDate, animateValue } from "./utils.js";
import * as State from "./state.js";

let clockInterval = null;
let statsInterval = null;

/**
 * Initialize all dashboard widgets.
 */
export function init() {
  initClock();
  initWeather();
  initSystemStats();
  initCalendar();
  initGoals();
  startLiveUpdates();
}

// ─── Clock ───

function initClock() {
  updateClock();
  clockInterval = setInterval(updateClock, 1000);
}

function updateClock() {
  const now = new Date();
  const timeEl = document.getElementById("hud-time");
  const dateEl = document.getElementById("hud-date");
  if (timeEl) timeEl.textContent = formatTime(now);
  if (dateEl) dateEl.textContent = formatDate(now);
}

// ─── Weather ───

function initWeather() {
  const weather = State.get("weather");
  updateWeatherDisplay(weather);

  State.subscribe("weather", (w) => updateWeatherDisplay(w));
}

function updateWeatherDisplay(w) {
  const el = document.getElementById("weather-panel");
  if (!el) return;
  el.querySelector(".weather-icon").textContent = w.icon;
  el.querySelector(".weather-temp").textContent = `${w.temp}°C`;
  el.querySelector(".weather-condition").textContent = w.condition;
  el.querySelector(".weather-details").innerHTML =
    `<span>💧 ${w.humidity}%</span><span>💨 ${w.wind} km/h</span>`;
}

// ─── Real System Stats ───

let batteryManager = null;
let cpuSamples = [];
let lastIdleDeadline = 0;
let cpuMeasureInterval = null;

async function initSystemStats() {
  // 1. Real Battery API
  await initBattery();

  // 2. Real RAM via performance.memory (Chrome only) or navigator.deviceMemory
  updateRAM();

  // 3. CPU estimation via requestIdleCallback or frame timing fallback
  initCPUMonitor();

  // Render initial stats
  updateSystemStatsDisplay();

  // Subscribe to state changes
  State.subscribe("system", () => updateSystemStatsDisplay());

  // Update stats periodically
  statsInterval = setInterval(() => {
    updateRAM();
    updateCPUFromSamples();
  }, 3000);
}

/**
 * Initialize Battery Status API for real battery readings.
 */
async function initBattery() {
  try {
    if ("getBattery" in navigator) {
      batteryManager = await navigator.getBattery();

      // Read real battery level
      const level = Math.round(batteryManager.level * 100);
      State.update("system", { battery: level });

      // Listen for battery level changes
      batteryManager.addEventListener("levelchange", () => {
        State.update("system", {
          battery: Math.round(batteryManager.level * 100),
        });
      });

      batteryManager.addEventListener("chargingchange", () => {
        // Re-read level on charging state change
        State.update("system", {
          battery: Math.round(batteryManager.level * 100),
        });
      });
    } else {
      // Battery API not available (desktop without battery, or unsupported browser)
      // Show 100% as a reasonable default for desktops
      State.update("system", { battery: 100 });
    }
  } catch (e) {
    console.warn("[JARVIS Dashboard] Battery API not available:", e.message);
    State.update("system", { battery: 100 });
  }
}

/**
 * Read real memory usage.
 * Chrome: uses performance.memory for actual JS heap usage.
 * Others: uses navigator.deviceMemory as a rough capacity indicator.
 */
function updateRAM() {
  // Chrome/Edge: real JS heap memory usage
  if (performance.memory) {
    const used = performance.memory.usedJSHeapSize;
    const total = performance.memory.totalJSHeapSize; // Allocated heap, not limit
    const limit = performance.memory.jsHeapSizeLimit;

    // Show usage relative to what's currently allocated (more meaningful for actual usage)
    // Also factor in limit for a broader perspective
    const pctOfAllocated = Math.round((used / total) * 100);
    const pctOfLimit = Math.round((used / limit) * 100);

    // Blend: use allocated% but cap it relative to limit to avoid misleading 99% readings
    const pct = Math.min(pctOfAllocated, Math.max(pctOfLimit * 2, 15));
    State.update("system", { ram: Math.min(100, Math.max(1, pct)) });
  } else if (navigator.deviceMemory) {
    // navigator.deviceMemory gives total device RAM in GB (approximate)
    // We can't know actual usage, but show a reasonable estimate
    const totalGB = navigator.deviceMemory;
    // Estimate browser tab uses ~200-500MB typically
    const estimatedUsageGB = 0.3;
    const pct = Math.round((estimatedUsageGB / totalGB) * 100);
    State.update("system", { ram: Math.min(95, Math.max(5, pct)) });
  } else {
    // No API available — show a stable reasonable estimate
    State.update("system", { ram: 35 });
  }
}

/**
 * Monitor CPU usage via requestIdleCallback (best available browser API)
 * or fall back to frame timing analysis.
 *
 * requestIdleCallback tells us how much idle time the browser has.
 * Less idle time = higher CPU usage.
 */
function initCPUMonitor() {
  if ("requestIdleCallback" in window) {
    // Use idle callback — measures actual browser busyness
    let busyTime = 0;
    let totalTime = 0;
    let lastMeasure = performance.now();

    function measureIdle(deadline) {
      const now = performance.now();
      const elapsed = now - lastMeasure;
      lastMeasure = now;

      // deadline.timeRemaining() tells us how much idle time is left in this frame
      const idleMs = deadline.timeRemaining();
      // The browser typically gives up to 50ms idle budget
      const maxIdle = 50;
      const busyPct = Math.max(0, 1 - (idleMs / maxIdle));

      cpuSamples.push(busyPct * 100);
      if (cpuSamples.length > 30) cpuSamples.shift();

      requestIdleCallback(measureIdle, { timeout: 100 });
    }

    requestIdleCallback(measureIdle, { timeout: 100 });
  } else {
    // Fallback: frame timing analysis
    let lastFrameTime = 0;

    function measureFrame(timestamp) {
      if (lastFrameTime > 0) {
        const delta = timestamp - lastFrameTime;
        // At 60fps, each frame should be ~16.67ms
        // Longer frames indicate higher CPU load
        const targetMs = 16.67;
        const load = Math.min(100, Math.max(0, ((delta - targetMs) / targetMs) * 50));
        cpuSamples.push(load);
        if (cpuSamples.length > 60) cpuSamples.shift();
      }
      lastFrameTime = timestamp;
      requestAnimationFrame(measureFrame);
    }
    requestAnimationFrame(measureFrame);
  }
}

/**
 * Calculate CPU from collected samples.
 */
function updateCPUFromSamples() {
  if (cpuSamples.length === 0) return;
  const avg = cpuSamples.reduce((a, b) => a + b, 0) / cpuSamples.length;
  // Clamp to reasonable range — browser can't truly measure system CPU,
  // but this gives a proportional indicator of browser thread busyness
  const scaledCPU = Math.min(100, Math.max(1, Math.round(avg)));
  State.update("system", { cpu: scaledCPU });
}

/**
 * Render the system stats display.
 */
function updateSystemStatsDisplay() {
  const sys = State.get("system");
  renderCircularProgress("stat-cpu", sys.cpu, "CPU");
  renderCircularProgress("stat-ram", sys.ram, "RAM");
  renderCircularProgress("stat-battery", sys.battery, "BAT");

  const onlineEl = document.getElementById("stat-online");
  if (onlineEl) {
    const isOnline = navigator.onLine;
    State.update("system", { online: isOnline });
    onlineEl.className = `online-indicator ${isOnline ? "online" : "offline"}`;
    onlineEl.textContent = isOnline ? "● ONLINE" : "○ OFFLINE";
  }
}

function renderCircularProgress(id, value, label) {
  const el = document.getElementById(id);
  if (!el) return;
  const pct = Math.round(value);
  const circumference = 2 * Math.PI * 28;
  const offset = circumference - (pct / 100) * circumference;
  const hue = pct > 80 ? 0 : pct > 60 ? 40 : 185;

  el.innerHTML = `
    <svg viewBox="0 0 64 64" class="stat-ring">
      <circle cx="32" cy="32" r="28" class="stat-ring-bg"/>
      <circle cx="32" cy="32" r="28" class="stat-ring-fill"
        style="stroke-dasharray:${circumference};stroke-dashoffset:${offset};stroke:hsl(${hue},100%,65%)"
        transform="rotate(-90 32 32)"/>
    </svg>
    <div class="stat-value">${pct}%</div>
    <div class="stat-label">${label}</div>
  `;
}

// ─── Calendar ───

function initCalendar() {
  const events = State.get("events");
  const el = document.getElementById("calendar-list");
  if (!el) return;

  el.innerHTML = events
    .map(
      (evt) => `
    <div class="calendar-event" id="event-${evt.id}">
      <div class="event-time">${evt.time}</div>
      <div class="event-info">
        <div class="event-title">${evt.title}</div>
        <div class="event-duration">${evt.duration}</div>
      </div>
    </div>
  `
    )
    .join("");
}

// ─── Goals ───

function initGoals() {
  renderGoals();
  State.subscribe("goals", renderGoals);
}

function renderGoals() {
  const goals = State.get("goals");
  const el = document.getElementById("goals-list");
  if (!el) return;

  el.innerHTML = goals
    .map((goal) => {
      const pct = Math.round((goal.current / goal.target) * 100);
      return `
      <div class="goal-item" id="goal-${goal.id}">
        <div class="goal-header">
          <span class="goal-label">${goal.label}</span>
          <span class="goal-progress-text">${goal.current}/${goal.target}${goal.unit ? " " + goal.unit : ""}</span>
        </div>
        <div class="goal-bar">
          <div class="goal-bar-fill" style="width:${pct}%"></div>
        </div>
      </div>
    `;
    })
    .join("");
}

// ─── Live Updates ───

function startLiveUpdates() {
  // Listen for online/offline changes
  window.addEventListener("online", () => State.update("system", { online: true }));
  window.addEventListener("offline", () => State.update("system", { online: false }));
}

/**
 * Cleanup intervals on destroy.
 */
export function destroy() {
  clearInterval(clockInterval);
  clearInterval(statsInterval);
}
