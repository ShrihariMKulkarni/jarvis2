/**
 * JARVIS AI OS — Navigation Module
 * Bottom navigation ring and panel switching.
 */

import * as State from "./state.js";

const views = ["dashboard", "focus", "research", "tools", "settings"];

/**
 * Initialize navigation.
 */
export function init() {
  const nav = document.getElementById("nav-ring");
  if (!nav) return;

  // Bind nav buttons
  nav.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const view = btn.dataset.view;
      if (view) switchView(view);
    });
  });

  // Set initial active
  updateActiveNav(State.get("activeView"));

  // Listen for state changes
  State.subscribe("activeView", (view) => updateActiveNav(view));

  // Keyboard shortcuts
  document.addEventListener("keydown", handleKeyNav);

  // Ensure correct initial panel visibility
  showViewPanels(State.get("activeView"));
}

/**
 * Switch to a different view.
 * @param {string} view
 */
export function switchView(view) {
  if (!views.includes(view)) return;

  const current = State.get("activeView");
  if (current === view) return;

  // Hide all view panels
  hideAllPanels();

  // After a brief delay, show new panels with staggered entrance
  setTimeout(() => {
    showViewPanels(view);
  }, 250);

  State.set("activeView", view);
}

/**
 * Hide all view-specific panels.
 */
function hideAllPanels() {
  views.forEach((v) => {
    const panels = document.querySelectorAll(`.view-${v}`);
    panels.forEach((panel) => {
      panel.classList.remove("panel-visible");
      panel.classList.add("panel-hidden");
    });
  });
}

/**
 * Show panels for a specific view with staggered animation.
 * @param {string} view
 */
function showViewPanels(view) {
  // First hide all
  views.forEach((v) => {
    if (v !== view) {
      document.querySelectorAll(`.view-${v}`).forEach((panel) => {
        panel.style.display = "none";
        panel.classList.remove("panel-visible");
        panel.classList.add("panel-hidden");
      });
    }
  });

  // Show target view panels with stagger
  const panels = document.querySelectorAll(`.view-${view}`);
  panels.forEach((panel, i) => {
    panel.style.display = "";
    setTimeout(() => {
      panel.classList.remove("panel-hidden");
      panel.classList.add("panel-visible");
    }, i * 100);
  });
}

/**
 * Update which nav button is active.
 */
function updateActiveNav(view) {
  const nav = document.getElementById("nav-ring");
  if (!nav) return;

  nav.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("nav-active", btn.dataset.view === view);
  });
}

/**
 * Handle keyboard shortcuts for navigation.
 */
function handleKeyNav(e) {
  // Don't trigger when typing in inputs
  if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;

  const keyMap = {
    "1": "dashboard",
    "2": "focus",
    "3": "research",
    "4": "tools",
    "5": "settings",
  };

  if (e.altKey && keyMap[e.key]) {
    e.preventDefault();
    switchView(keyMap[e.key]);
  }

  // Escape to go back to dashboard
  if (e.key === "Escape") {
    const current = State.get("activeView");
    if (current !== "dashboard") {
      switchView("dashboard");
    }
  }
}
