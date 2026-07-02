/**
 * JARVIS AI OS — HUD Panel Manager
 * Controls AI status display, animations, and transcript overlay.
 */

import * as State from "./state.js";

/**
 * Initialize HUD panel system.
 */
export function init() {
  // Listen for AI state changes to update the HUD
  State.subscribe("aiState", updateAIStatusDisplay);
  updateAIStatusDisplay(State.get("aiState"));

  // Listen for transcript updates
  State.subscribe("transcript", (text) => {
    const transcriptEl = document.getElementById("ai-transcript");
    if (transcriptEl) {
      const textEl = transcriptEl.querySelector(".transcript-text");
      if (textEl) textEl.textContent = text || "Listening...";
    }
  });

  // Listen for AI response updates
  State.subscribe("aiResponse", (text) => {
    const responseEl = document.getElementById("ai-response-text");
    if (responseEl) {
      responseEl.textContent = text;
      responseEl.classList.add("response-visible");
      setTimeout(() => responseEl.classList.remove("response-visible"), 6000);
    }
  });

  // Staggered entrance animation on load
  setTimeout(() => animateEntrance(), 600);
}

/**
 * Update AI status display elements.
 * @param {string} aiState
 */
function updateAIStatusDisplay(aiState) {
  const statusText = document.getElementById("ai-status-text");
  const statusDot = document.getElementById("ai-status-dot");
  const coreShell = document.querySelector(".core-shell");
  const transcriptEl = document.getElementById("ai-transcript");

  const statusLabels = {
    idle: "IDLE",
    listening: "LISTENING",
    thinking: "PROCESSING",
    speaking: "SPEAKING",
  };

  const statusColors = {
    idle: "var(--cyan)",
    listening: "#00ff88",
    thinking: "var(--purple)",
    speaking: "var(--blue)",
  };

  if (statusText) statusText.textContent = statusLabels[aiState] || "IDLE";
  if (statusDot) statusDot.style.background = statusColors[aiState];

  // Update core shell class for animation changes
  if (coreShell) {
    coreShell.classList.remove("core-idle", "core-listening", "core-thinking", "core-speaking");
    coreShell.classList.add(`core-${aiState}`);
  }

  // Show/hide transcript
  if (transcriptEl) {
    if (aiState === "listening") {
      transcriptEl.classList.add("transcript-visible");
    } else if (aiState === "idle") {
      setTimeout(() => transcriptEl.classList.remove("transcript-visible"), 2000);
    }
  }
}

/**
 * Staggered entrance animation for initial load.
 */
function animateEntrance() {
  // Animate status bar
  const statusBar = document.getElementById("status-bar");
  if (statusBar) statusBar.classList.add("bar-visible");

  // Animate dashboard panels with stagger
  setTimeout(() => {
    const panels = document.querySelectorAll(".hud-panel.view-dashboard");
    panels.forEach((panel, i) => {
      setTimeout(() => {
        panel.classList.remove("panel-hidden");
        panel.classList.add("panel-visible");
      }, i * 120);
    });
  }, 200);

  // Animate nav ring
  setTimeout(() => {
    const navRing = document.getElementById("nav-ring");
    if (navRing) navRing.classList.add("nav-visible");
  }, 600);

  // Animate voice area
  setTimeout(() => {
    const voiceArea = document.getElementById("voice-area");
    if (voiceArea) voiceArea.classList.add("voice-visible");
  }, 800);
}
