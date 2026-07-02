/**
 * JARVIS AI OS — Execution Server Connection Manager
 * Manages WebSocket and REST API connections to the local Node.js execution server.
 */

import * as State from "./state.js";
import * as Notifications from "./notifications.js";

const DEFAULT_URL = "http://localhost:3001";
let serverUrl = DEFAULT_URL;
let ws = null;
let connected = false;
let reconnectTimer = null;
let reconnectAttempts = 0;
const MAX_RECONNECT = 5;

// ─── State Extension ───

// Add server connection state
State.set("serverConnected", false);

// ─── REST API ───

/**
 * Make a REST API call to the execution server.
 * @param {string} endpoint - API endpoint (e.g., "/api/system/stats")
 * @param {object} options - fetch options
 * @returns {Promise<object>}
 */
export async function api(endpoint, options = {}) {
  const url = `${serverUrl}${endpoint}`;
  const defaultHeaders = { "Content-Type": "application/json" };

  try {
    const response = await fetch(url, {
      ...options,
      headers: { ...defaultHeaders, ...options.headers },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || `Server error: ${response.status}`);
    }
    return data;
  } catch (err) {
    if (err.message.includes("Failed to fetch") || err.message.includes("NetworkError")) {
      connected = false;
      State.set("serverConnected", false);
      throw new Error("Execution Server is offline. Start it with: cd server && npm start");
    }
    throw err;
  }
}

/**
 * Shorthand POST request.
 */
export async function post(endpoint, body) {
  return api(endpoint, { method: "POST", body });
}

/**
 * Shorthand GET request.
 */
export async function get(endpoint) {
  return api(endpoint, { method: "GET" });
}

// ─── WebSocket Connection ───

/**
 * Connect to the execution server via WebSocket.
 */
export function connectWebSocket() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return;
  }

  const wsUrl = serverUrl.replace(/^http/, "ws") + "/ws";

  try {
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      console.log("%c[JARVIS Server] WebSocket connected", "color:#00ff88");
      connected = true;
      reconnectAttempts = 0;
      State.set("serverConnected", true);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        handleServerMessage(msg);
      } catch { /* ignore malformed */ }
    };

    ws.onclose = () => {
      connected = false;
      State.set("serverConnected", false);
      scheduleReconnect();
    };

    ws.onerror = () => {
      // onclose will fire after this
    };
  } catch {
    connected = false;
    State.set("serverConnected", false);
  }
}

/**
 * Disconnect WebSocket.
 */
export function disconnect() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  reconnectAttempts = MAX_RECONNECT; // Prevent auto-reconnect
  if (ws) {
    ws.close();
    ws = null;
  }
  connected = false;
  State.set("serverConnected", false);
}

function scheduleReconnect() {
  if (reconnectAttempts >= MAX_RECONNECT) return;
  reconnectAttempts++;
  const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 30000);
  reconnectTimer = setTimeout(() => connectWebSocket(), delay);
}

function handleServerMessage(msg) {
  switch (msg.type) {
    case "connected":
      console.log(`[JARVIS Server] ${msg.message} (v${msg.version})`);
      break;
    case "system-event":
      // Future: handle real-time system events
      break;
    default:
      break;
  }
}

// ─── Health Check ───

/**
 * Check if the execution server is online.
 * @returns {Promise<boolean>}
 */
export async function checkHealth() {
  try {
    const data = await get("/api/health");
    connected = data.status === "online";
    State.set("serverConnected", connected);
    return connected;
  } catch {
    connected = false;
    State.set("serverConnected", false);
    return false;
  }
}

/**
 * Initialize the connection manager — try to connect.
 */
export async function init() {
  const isOnline = await checkHealth();
  if (isOnline) {
    connectWebSocket();
    console.log("%c[JARVIS Server] Execution server connected", "color:#00ff88");
  } else {
    console.log("%c[JARVIS Server] Execution server offline — features limited", "color:#ff9800");
  }
  return isOnline;
}

/**
 * Get connection status.
 */
export function isConnected() {
  return connected;
}

/**
 * Update server URL.
 */
export function setServerUrl(url) {
  serverUrl = url;
}
