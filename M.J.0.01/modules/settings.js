/**
 * JARVIS AI OS — Settings Panel
 * Voice settings, API key management, AI model selection, data management.
 */

import * as State from "./state.js";
import * as Voice from "./voice.js";
import * as Notifications from "./notifications.js";
import { storeAPIKey, getAPIKey, hasAPIKey, clearAllKeys, createProvider } from "./ai/provider.js";
import "./ai/gemini.js"; // Ensure GeminiProvider is registered
import * as Memory from "./memory.js";
import * as Server from "./server.js";

/**
 * Initialize settings panel.
 */
export function init() {
  bindVoiceSettings();
  bindGeneralSettings();
  bindAPIKeySettings();
  bindServerSettings();
  bindRAGSettings();
  bindDataManagement();
  populateVoices();

  // Chrome loads voices asynchronously
  if (window.speechSynthesis) {
    window.speechSynthesis.onvoiceschanged = populateVoices;
  }

  // Sync server status indicator in status bar
  State.subscribe("serverConnected", (connected) => {
    const indicator = document.getElementById("stat-server");
    if (indicator) {
      indicator.className = `server-indicator ${connected ? "online" : "offline"}`;
      indicator.textContent = connected ? "◆ SERVER" : "◇ SERVER";
    }
    updateServerStatus();
    // Refresh RAG stats when server comes online
    if (connected) updateRAGStats();
  });
}

function bindVoiceSettings() {
  const speedSlider = document.getElementById("setting-voice-speed");
  const pitchSlider = document.getElementById("setting-voice-pitch");
  const speedVal = document.getElementById("voice-speed-value");
  const pitchVal = document.getElementById("voice-pitch-value");

  if (speedSlider) {
    speedSlider.value = State.get("preferences").voiceSpeed;
    speedSlider.addEventListener("input", () => {
      const v = parseFloat(speedSlider.value);
      State.update("preferences", { voiceSpeed: v });
      if (speedVal) speedVal.textContent = v.toFixed(1);
    });
  }

  if (pitchSlider) {
    pitchSlider.value = State.get("preferences").voicePitch;
    pitchSlider.addEventListener("input", () => {
      const v = parseFloat(pitchSlider.value);
      State.update("preferences", { voicePitch: v });
      if (pitchVal) pitchVal.textContent = v.toFixed(1);
    });
  }

  // Test voice button
  const testBtn = document.getElementById("setting-test-voice");
  if (testBtn) {
    testBtn.addEventListener("click", () => {
      const name = State.get("userName");
      Voice.speak(name
        ? `Hello ${name}, I am JARVIS. Your personal AI operating system.`
        : "Hello, I am JARVIS. Your personal AI operating system."
      );
    });
  }
}

function populateVoices() {
  const select = document.getElementById("setting-voice-name");
  if (!select) return;

  const voices = Voice.getVoices();
  const current = State.get("preferences").voiceName;

  select.innerHTML = '<option value="">Default Voice</option>' +
    voices
      .filter((v) => v.lang.startsWith("en"))
      .map((v) => `<option value="${v.name}" ${v.name === current ? "selected" : ""}>${v.name}</option>`)
      .join("");

  select.addEventListener("change", () => {
    State.update("preferences", { voiceName: select.value });
  });
}

function bindGeneralSettings() {
  // Pomodoro duration settings
  const workDur = document.getElementById("setting-work-duration");
  const breakDur = document.getElementById("setting-break-duration");
  const longBreakDur = document.getElementById("setting-long-break-duration");

  if (workDur) {
    workDur.value = State.get("pomodoro").workDuration / 60;
    workDur.addEventListener("change", () => {
      const mins = parseInt(workDur.value) || 25;
      State.update("pomodoro", { workDuration: mins * 60 });
    });
  }

  if (breakDur) {
    breakDur.value = State.get("pomodoro").breakDuration / 60;
    breakDur.addEventListener("change", () => {
      const mins = parseInt(breakDur.value) || 5;
      State.update("pomodoro", { breakDuration: mins * 60 });
    });
  }

  if (longBreakDur) {
    longBreakDur.value = State.get("pomodoro").longBreakDuration / 60;
    longBreakDur.addEventListener("change", () => {
      const mins = parseInt(longBreakDur.value) || 15;
      State.update("pomodoro", { longBreakDuration: mins * 60 });
    });
  }

  // Ambient volume
  const volSlider = document.getElementById("setting-ambient-volume");
  if (volSlider) {
    volSlider.value = State.get("preferences").ambientVolume;
    volSlider.addEventListener("input", () => {
      State.update("preferences", { ambientVolume: parseFloat(volSlider.value) });
    });
  }
}

// ─── API Key Management ───

function bindAPIKeySettings() {
  // Gemini API Key
  const geminiInput = document.getElementById("setting-gemini-key");
  const geminiToggle = document.getElementById("setting-gemini-key-toggle");
  const geminiTest = document.getElementById("setting-gemini-test");
  const geminiStatus = document.getElementById("setting-gemini-status");

  if (geminiInput) {
    // Load existing key status
    updateKeyStatus("gemini", geminiStatus);

    // Toggle visibility
    if (geminiToggle) {
      geminiToggle.addEventListener("click", () => {
        const isPassword = geminiInput.type === "password";
        geminiInput.type = isPassword ? "text" : "password";
        geminiToggle.textContent = isPassword ? "🙈" : "👁";
      });
    }

    // Save key on blur or Enter
    const saveKey = () => {
      const key = geminiInput.value.trim();
      if (key) {
        storeAPIKey("gemini", key);
        State.update("apiKeys", { gemini: true });
        updateKeyStatus("gemini", geminiStatus);
        Notifications.success("API Key Saved", "Gemini API key has been configured.");
      }
    };

    geminiInput.addEventListener("blur", saveKey);
    geminiInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") saveKey();
    });

    // Test connection
    if (geminiTest) {
      geminiTest.addEventListener("click", async () => {
        geminiTest.textContent = "⏳ Testing...";
        geminiTest.disabled = true;

        try {
          const key = geminiInput.value.trim() || getAPIKey("gemini");
          if (!key) {
            Notifications.warning("No Key", "Please enter a Gemini API key first.");
            geminiTest.textContent = "🔌 Test Connection";
            geminiTest.disabled = false;
            return;
          }

          // Save the key if just entered
          if (geminiInput.value.trim()) {
            storeAPIKey("gemini", key);
            State.update("apiKeys", { gemini: true });
          }

          const provider = createProvider("gemini", key);
          const result = await provider.testConnection();

          if (result.success) {
            Notifications.success("Connection OK", "Gemini API is working correctly.");
            updateKeyStatus("gemini", geminiStatus);
          } else {
            Notifications.warning("Connection Failed", result.message);
          }
        } catch (err) {
          Notifications.warning("Test Failed", err.message);
        }

        geminiTest.textContent = "🔌 Test Connection";
        geminiTest.disabled = false;
      });
    }
  }

  // OpenWeather API Key
  const weatherInput = document.getElementById("setting-weather-key");
  if (weatherInput) {
    const saveWeatherKey = () => {
      const key = weatherInput.value.trim();
      if (key) {
        storeAPIKey("openweather", key);
        State.update("apiKeys", { openweather: true });
        Notifications.success("API Key Saved", "OpenWeather API key configured.");
      }
    };
    weatherInput.addEventListener("blur", saveWeatherKey);
    weatherInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") saveWeatherKey();
    });
  }
}

function updateKeyStatus(provider, statusEl) {
  if (!statusEl) return;
  const configured = hasAPIKey(provider);
  statusEl.textContent = configured ? "✓ Configured" : "✕ Not set";
  statusEl.className = `key-status ${configured ? "key-configured" : "key-missing"}`;
}

// ─── Data Management ───

function bindDataManagement() {
  const clearBtn = document.getElementById("setting-clear-data");
  if (clearBtn) {
    clearBtn.addEventListener("click", async () => {
      if (confirm("This will clear ALL data: memories, conversations, and API keys. Continue?")) {
        await Memory.clearAllData();
        clearAllKeys();
        State.set("memories", []);
        State.set("conversations", []);
        State.set("userName", "");
        State.update("apiKeys", { gemini: false, openweather: false });
        Notifications.success("Data Cleared", "All JARVIS data has been reset.");

        // Update status indicators
        updateKeyStatus("gemini", document.getElementById("setting-gemini-status"));
        updateMemoryStats();
      }
    });
  }

  // Export data
  const exportBtn = document.getElementById("setting-export-data");
  if (exportBtn) {
    exportBtn.addEventListener("click", async () => {
      try {
        const data = await Memory.exportData();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `jarvis-data-${new Date().toISOString().split("T")[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);
        Notifications.success("Export Complete", "Data exported successfully.");
      } catch (err) {
        Notifications.warning("Export Failed", err.message);
      }
    });
  }

  // Initial memory stats
  updateMemoryStats();
}

async function updateMemoryStats() {
  const countEl = document.getElementById("setting-memory-count");
  const convCountEl = document.getElementById("setting-conv-count");
  if (countEl) {
    const count = await Memory.getMemoryCount();
    countEl.textContent = count;
  }
  if (convCountEl) {
    const count = await Memory.getConversationCount();
    convCountEl.textContent = count;
  }
}

// ─── Execution Server Settings ───

function bindServerSettings() {
  const testBtn = document.getElementById("setting-server-test");
  const urlInput = document.getElementById("setting-server-url");
  const ghInput = document.getElementById("setting-github-token");
  const ghToggle = document.getElementById("setting-github-token-toggle");

  // Test server connection
  if (testBtn) {
    testBtn.addEventListener("click", async () => {
      testBtn.textContent = "⏳ Testing...";
      testBtn.disabled = true;

      // Update URL if changed
      if (urlInput && urlInput.value.trim()) {
        Server.setServerUrl(urlInput.value.trim());
      }

      const online = await Server.checkHealth();
      if (online) {
        Server.connectWebSocket();
        Notifications.success("Server Connected", "Execution server is online and ready.");
      } else {
        Notifications.warning("Server Offline", "Could not reach the execution server. Make sure it's running.");
      }

      testBtn.textContent = "🔌 Test Server";
      testBtn.disabled = false;
    });
  }

  // GitHub token toggle
  if (ghInput && ghToggle) {
    ghToggle.addEventListener("click", () => {
      const isPassword = ghInput.type === "password";
      ghInput.type = isPassword ? "text" : "password";
      ghToggle.textContent = isPassword ? "🙈" : "👁";
    });

    const saveGhToken = () => {
      const token = ghInput.value.trim();
      if (token) {
        storeAPIKey("github", token);
        Notifications.success("Token Saved", "GitHub token has been configured.");
      }
    };
    ghInput.addEventListener("blur", saveGhToken);
    ghInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") saveGhToken();
    });
  }

  // Initial status
  updateServerStatus();
}

function updateServerStatus() {
  const statusEl = document.getElementById("setting-server-status");
  if (!statusEl) return;
  const connected = State.get("serverConnected");
  statusEl.textContent = connected ? "✓ Online" : "◆ Offline";
  statusEl.className = `key-status ${connected ? "key-configured" : "key-missing"}`;
}

// ─── RAG Knowledge Base Settings ───

function bindRAGSettings() {
  const clearBtn = document.getElementById("setting-rag-clear");
  if (clearBtn) {
    clearBtn.addEventListener("click", async () => {
      if (confirm("This will clear ALL ingested documents from the knowledge base. Continue?")) {
        if (!Server.isConnected()) {
          Notifications.warning("Server Offline", "Cannot clear knowledge base — execution server is not running.");
          return;
        }
        try {
          const result = await Server.api("/api/rag/clear", { method: "DELETE" });
          Notifications.success("Knowledge Base Cleared", result.message || "All documents removed.");
          updateRAGStats();
        } catch (err) {
          Notifications.warning("Clear Failed", err.message);
        }
      }
    });
  }

  // Initial load
  updateRAGStats();
}

async function updateRAGStats() {
  const docCountEl = document.getElementById("setting-rag-doc-count");
  const chunkCountEl = document.getElementById("setting-rag-chunk-count");

  if (!docCountEl && !chunkCountEl) return;
  if (!Server.isConnected()) {
    if (docCountEl) docCountEl.textContent = "—";
    if (chunkCountEl) chunkCountEl.textContent = "—";
    return;
  }

  try {
    const data = await Server.get("/api/rag/stats");
    if (data.stats) {
      if (docCountEl) docCountEl.textContent = data.stats.totalDocuments;
      if (chunkCountEl) chunkCountEl.textContent = data.stats.totalChunks;
    }
  } catch {
    if (docCountEl) docCountEl.textContent = "—";
    if (chunkCountEl) chunkCountEl.textContent = "—";
  }
}

