/**
 * JARVIS AI OS — Notification System
 * Toast notifications with auto-dismiss and animations.
 */

import { uid } from "./utils.js";
import * as State from "./state.js";

let container = null;

/**
 * Initialize the notification system.
 */
export function init() {
  container = document.getElementById("notification-container");
}

/**
 * Show a notification toast.
 * @param {object} options
 * @param {'info'|'success'|'warning'|'alert'} options.type
 * @param {string} options.title
 * @param {string} [options.message]
 * @param {number} [options.duration] - ms, default 4000
 */
export function notify({ type = "info", title, message = "", duration = 4000 }) {
  if (!container) return;

  const id = uid();
  const icons = {
    info: "ℹ",
    success: "✓",
    warning: "⚠",
    alert: "✕",
  };

  const toast = document.createElement("div");
  toast.className = `notification notification-${type}`;
  toast.id = `notif-${id}`;
  toast.innerHTML = `
    <div class="notif-icon">${icons[type]}</div>
    <div class="notif-body">
      <div class="notif-title">${title}</div>
      ${message ? `<div class="notif-message">${message}</div>` : ""}
    </div>
    <button class="notif-close" aria-label="Dismiss notification">&times;</button>
    <div class="notif-progress" style="animation-duration:${duration}ms"></div>
  `;

  toast.querySelector(".notif-close").addEventListener("click", () => dismiss(toast));

  container.prepend(toast);

  // Trigger entrance animation
  requestAnimationFrame(() => toast.classList.add("notif-enter"));

  // Auto dismiss
  setTimeout(() => dismiss(toast), duration);
}

/**
 * Dismiss a notification toast.
 * @param {HTMLElement} toast
 */
function dismiss(toast) {
  if (!toast || toast.classList.contains("notif-exit")) return;
  toast.classList.remove("notif-enter");
  toast.classList.add("notif-exit");
  toast.addEventListener("animationend", () => toast.remove(), { once: true });
  // Fallback removal
  setTimeout(() => { if (toast.parentNode) toast.remove(); }, 500);
}

/**
 * Show a system notification (convenience wrappers).
 */
export function info(title, message) {
  notify({ type: "info", title, message });
}

export function success(title, message) {
  notify({ type: "success", title, message });
}

export function warning(title, message) {
  notify({ type: "warning", title, message });
}

export function alert(title, message) {
  notify({ type: "alert", title, message });
}
