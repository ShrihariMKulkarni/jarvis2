/**
 * JARVIS AI OS — Enhanced Voice Engine
 * Real AI integration via Gemini with streaming, wake word, and continuous listening.
 *
 * Architecture:
 *   User speaks → Voice Engine → AI Brain (Gemini) → Tool Router → Response
 */

import * as State from "./state.js";
import * as Notifications from "./notifications.js";
import { createProvider, hasAPIKey } from "./ai/provider.js";
import { buildSystemPrompt } from "./ai/gemini.js";
import { getToolDefinitions, executeTool } from "./ai/tools.js";
import * as Memory from "./memory.js";

let recognition = null;
let synthesis = window.speechSynthesis;
let isSupported = false;
let waveformCanvas = null;
let waveCtx = null;
let analyser = null;
let audioCtx = null;
let micStream = null;
let animFrameId = null;
let conversationHistory = [];
let isProcessing = false;

// ─── Continuous speech accumulation ───
let finalTranscript = "";
let silenceTimer = null;
const SILENCE_TIMEOUT = 1500; // ms to wait after last speech before processing
let micPermissionDenied = false; // Tracks if mic access was denied to prevent error spam

/**
 * Initialize voice engine.
 */
export function init() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  isSupported = !!SpeechRecognition && !!synthesis;

  if (!isSupported) {
    console.warn("[JARVIS Voice] Web Speech API not supported in this browser.");
    return;
  }

  recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = "en-US";
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    finalTranscript = "";
    State.set("aiState", "listening");
    startWaveform();
  };

  recognition.onresult = (event) => {
    let interim = "";

    // Rebuild full final transcript from all results
    let accumulatedFinal = "";
    for (let i = 0; i < event.results.length; i++) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        accumulatedFinal += transcript;
      } else {
        interim += transcript;
      }
    }

    // Update the accumulated final transcript
    if (accumulatedFinal) {
      finalTranscript = accumulatedFinal;
    }

    // Show the user what's been heard so far (final + interim)
    State.set("transcript", (finalTranscript + " " + interim).trim());

    // Reset silence timer on each result — wait for user to finish speaking
    if (silenceTimer) clearTimeout(silenceTimer);

    if (finalTranscript) {
      silenceTimer = setTimeout(() => {
        // User has stopped speaking for SILENCE_TIMEOUT ms — process input
        const input = finalTranscript.trim();
        finalTranscript = "";
        if (input && !isProcessing) {
          // Stop recognition before processing to avoid overlap
          try { recognition.stop(); } catch { /* ignore */ }
          handleUserInput(input);
        }
      }, SILENCE_TIMEOUT);
    }
  };

  recognition.onerror = (event) => {
    console.warn("[JARVIS Voice] Error:", event.error);
    if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null; }
    finalTranscript = "";

    if (event.error === "not-allowed") {
      // Microphone permission denied or page not served over HTTPS
      micPermissionDenied = true;
      Notifications.warning(
        "Microphone Blocked",
        "Allow microphone access in your browser, or serve the page via HTTPS / localhost."
      );
    } else if (event.error !== "no-speech" && event.error !== "aborted") {
      Notifications.warning("Voice Error", `Speech recognition error: ${event.error}`);
    }
    stopListening();
  };

  recognition.onend = () => {
    stopWaveform();
    // Don't restart if mic permission was denied — avoids error loop
    if (micPermissionDenied) {
      State.set("aiState", "idle");
      return;
    }
    // If we were still listening (not interrupted by processing), decide what to do
    if (State.get("aiState") === "listening" && !isProcessing) {
      const prefs = State.get("preferences");
      if (prefs.continuousListening) {
        // Restart for continuous listening mode
        try { recognition.start(); } catch { /* ignore */ }
      } else {
        // Process any remaining accumulated transcript
        if (finalTranscript.trim()) {
          const input = finalTranscript.trim();
          finalTranscript = "";
          if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null; }
          handleUserInput(input);
        } else {
          State.set("aiState", "idle");
        }
      }
    } else if (!isProcessing) {
      State.set("aiState", "idle");
    }
  };

  // Setup waveform canvas
  waveformCanvas = document.getElementById("voice-waveform");
  if (waveformCanvas) {
    waveCtx = waveformCanvas.getContext("2d");
  }

  // Bind mic button
  const micBtn = document.getElementById("mic-button");
  if (micBtn) {
    micBtn.addEventListener("click", toggleListening);
  }

  // Bind keyboard shortcut (Space to toggle)
  document.addEventListener("keydown", (e) => {
    if (e.code === "Space" && e.target === document.body) {
      e.preventDefault();
      // If AI is speaking, interrupt it
      if (State.get("aiState") === "speaking") {
        stopSpeaking();
        startListening();
      } else {
        toggleListening();
      }
    }
  });

  // Gemini provider is loaded via static import at the top (gemini.js)
}

/**
 * Toggle listening on/off.
 */
export function toggleListening() {
  const current = State.get("aiState");
  if (current === "listening") {
    stopListening();
  } else if (current === "speaking") {
    // Interrupt: stop speaking and start listening
    stopSpeaking();
    startListening();
  } else if (current === "idle") {
    startListening();
  }
}

/**
 * Start listening for voice input.
 */
export function startListening() {
  if (!isSupported || !recognition) return;
  // Reset accumulation state and permission flag (user is explicitly retrying)
  micPermissionDenied = false;
  finalTranscript = "";
  if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null; }
  State.set("transcript", "");
  try {
    recognition.start();
  } catch (e) {
    // Already started
  }
}

/**
 * Stop listening.
 */
export function stopListening() {
  if (!recognition) return;
  // Clear any pending silence timer
  if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null; }
  finalTranscript = "";
  try {
    recognition.stop();
  } catch (e) {
    // Not started
  }
  stopWaveform();
  State.set("aiState", "idle");
}

/**
 * Speak text using Web Speech Synthesis.
 * @param {string} text
 * @returns {Promise<void>}
 */
export function speak(text) {
  return new Promise((resolve) => {
    if (!synthesis) { resolve(); return; }

    // Cancel any ongoing speech
    synthesis.cancel();

    const prefs = State.get("preferences");
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = prefs.voiceSpeed;
    utterance.pitch = prefs.voicePitch;
    utterance.volume = 1;

    // Try to set voice
    if (prefs.voiceName) {
      const voices = synthesis.getVoices();
      const match = voices.find((v) => v.name === prefs.voiceName);
      if (match) utterance.voice = match;
    }

    State.set("aiState", "speaking");
    State.set("aiResponse", text);

    utterance.onend = () => {
      State.set("aiState", "idle");

      // Conversation mode: auto-resume listening
      const prefs = State.get("preferences");
      if (prefs.continuousListening) {
        setTimeout(() => {
          if (State.get("aiState") === "idle") {
            startListening();
          }
        }, 500);
      }

      resolve();
    };

    utterance.onerror = () => {
      State.set("aiState", "idle");
      resolve();
    };

    synthesis.speak(utterance);
  });
}

/**
 * Stop speaking.
 */
export function stopSpeaking() {
  if (synthesis) synthesis.cancel();
  State.set("aiState", "idle");
}

/**
 * Handle user voice input — routes to Gemini AI or falls back to pattern matching.
 * @param {string} input
 */
async function handleUserInput(input) {
  if (isProcessing) return;
  isProcessing = true;

  const startTime = Date.now();
  State.set("aiState", "thinking");

  // Check for wake word in continuous mode
  const prefs = State.get("preferences");
  if (prefs.wakeWordEnabled && prefs.continuousListening) {
    const lower = input.toLowerCase();
    if (!lower.includes("jarvis") && !lower.includes("hey jarvis")) {
      // Not addressed to us, ignore
      isProcessing = false;
      State.set("aiState", "idle");
      return;
    }
    // Strip wake word
    input = input.replace(/hey\s*jarvis[,.]?\s*/gi, "").replace(/jarvis[,.]?\s*/gi, "").trim();
    if (!input) {
      input = "Yes?";
    }
  }

  // Try Gemini AI first
  if (hasAPIKey("gemini")) {
    try {
      await handleWithGemini(input, startTime);
      isProcessing = false;
      return;
    } catch (err) {
      console.error("[JARVIS Voice] Gemini error:", err);
      Notifications.warning("AI Error", err.message);
    }
  }

  // Fallback to pattern matching
  await handleWithPatterns(input);
  isProcessing = false;
}

/**
 * Handle input using Gemini AI with tool calling.
 */
async function handleWithGemini(input, startTime) {
  const provider = createProvider("gemini");

  // Build context
  const context = {
    userName: State.get("userName"),
    weather: State.get("weather"),
    goals: State.get("goals"),
    memories: State.get("memories"),
  };

  // Build messages
  const systemPrompt = buildSystemPrompt(context);
  const messages = [
    { role: "system", parts: [{ text: systemPrompt }] },
  ];

  // Add recent conversation context (last 5 exchanges)
  const recentHistory = conversationHistory.slice(-10);
  messages.push(...recentHistory);

  // Add current user input
  messages.push({ role: "user", parts: [{ text: input }] });

  // Get tool definitions
  const tools = getToolDefinitions();

  // Stream the response
  let fullResponse = "";
  const responseEl = document.getElementById("ai-response-text");
  if (responseEl) {
    responseEl.textContent = "";
    responseEl.classList.add("response-visible");
  }

  const result = await provider.stream(messages, tools, (chunk) => {
    fullResponse += chunk;
    if (responseEl) {
      responseEl.textContent = fullResponse;
    }
  });

  // Handle tool calls
  if (result.toolCalls && result.toolCalls.length > 0) {
    for (const toolCall of result.toolCalls) {
      const toolResult = await executeTool(toolCall.name, toolCall.args);

      // Send tool result back to Gemini
      const toolMessages = [
        ...messages,
        { role: "model", parts: [{ functionCall: toolCall }] },
        {
          role: "user",
          parts: [{
            functionResponse: {
              name: toolCall.name,
              response: toolResult,
            },
          }],
        },
      ];

      fullResponse = "";
      if (responseEl) responseEl.textContent = "";

      const followUp = await provider.stream(toolMessages, [], (chunk) => {
        fullResponse += chunk;
        if (responseEl) responseEl.textContent = fullResponse;
      });

      result.text = followUp.text || fullResponse;
      result.usage = followUp.usage;
    }
  }

  const finalText = result.text || fullResponse;

  // Update conversation history
  conversationHistory.push(
    { role: "user", parts: [{ text: input }] },
    { role: "model", parts: [{ text: finalText }] }
  );

  // Keep history manageable
  if (conversationHistory.length > 20) {
    conversationHistory = conversationHistory.slice(-16);
  }

  // Save conversation to memory
  const duration = Date.now() - startTime;
  try {
    await Memory.saveConversation({
      userInput: input,
      aiResponse: finalText,
      toolsUsed: (result.toolCalls || []).map((tc) => tc.name),
      duration,
      tokenUsage: result.usage,
    });
  } catch {
    // Memory not initialized yet
  }

  // Speak the response
  await speak(finalText);

  // Clear response display after speaking
  if (responseEl) {
    setTimeout(() => responseEl.classList.remove("response-visible"), 3000);
  }
}

/**
 * Fallback: pattern-matched responses when no API key is configured.
 */
async function handleWithPatterns(input) {
  // Simulate AI thinking delay
  await new Promise((r) => setTimeout(r, 1200 + Math.random() * 800));

  const lower = input.toLowerCase();
  let response;

  if (lower.includes("time") || lower.includes("what time")) {
    const now = new Date();
    response = `The current time is ${now.getHours()}:${String(now.getMinutes()).padStart(2, "0")}.`;
  } else if (lower.includes("weather")) {
    const w = State.get("weather");
    response = `Currently it's ${w.temp} degrees and ${w.condition.toLowerCase()}. Humidity is at ${w.humidity} percent.`;
  } else if (lower.includes("focus") || lower.includes("pomodoro")) {
    response = "Starting a focus session for you. I'll keep distractions at bay. You've got this.";
  } else if (lower.includes("hello") || lower.includes("hi") || lower.includes("hey")) {
    const name = State.get("userName");
    response = name
      ? `Hello ${name}! How can I assist you today?`
      : "Hello! I'm JARVIS, your AI operating system. How can I assist you today?";
  } else if (lower.includes("who are you") || lower.includes("your name")) {
    response = "I am JARVIS — Just A Rather Very Intelligent System. Your personal AI companion.";
  } else if (lower.includes("good morning") || lower.includes("morning")) {
    const name = State.get("userName");
    response = `Good morning${name ? " " + name : ""}! Ready to make today productive. You have 3 events scheduled.`;
  } else if (lower.includes("thank")) {
    response = "You're welcome. Always here to help.";
  } else {
    response = `I heard: "${input}". Configure your Gemini API key in Settings to unlock my full intelligence.`;
  }

  isProcessing = false;
  await speak(response);
}

/**
 * Get available voices.
 * @returns {SpeechSynthesisVoice[]}
 */
export function getVoices() {
  if (!synthesis) return [];
  return synthesis.getVoices();
}

// ─── Waveform Visualization ───

async function startWaveform() {
  if (!waveformCanvas || !waveCtx) return;

  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const source = audioCtx.createMediaStreamSource(micStream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    drawWaveform();
  } catch (e) {
    // Fall back to simulated waveform
    drawSimulatedWaveform();
  }
}

function stopWaveform() {
  if (animFrameId) cancelAnimationFrame(animFrameId);
  animFrameId = null;
  if (micStream) {
    micStream.getTracks().forEach((t) => t.stop());
    micStream = null;
  }
  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }
  analyser = null;

  // Clear canvas
  if (waveCtx && waveformCanvas) {
    waveCtx.clearRect(0, 0, waveformCanvas.width, waveformCanvas.height);
  }
}

function drawWaveform() {
  if (!analyser || !waveCtx || !waveformCanvas) return;

  const bufferLength = analyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);
  const W = waveformCanvas.width;
  const H = waveformCanvas.height;

  function draw() {
    animFrameId = requestAnimationFrame(draw);
    analyser.getByteFrequencyData(dataArray);

    waveCtx.clearRect(0, 0, W, H);
    const barWidth = (W / bufferLength) * 2;
    let x = 0;

    for (let i = 0; i < bufferLength; i++) {
      const barHeight = (dataArray[i] / 255) * H * 0.8;
      const hue = 185 + (i / bufferLength) * 40;
      waveCtx.fillStyle = `hsla(${hue}, 100%, 65%, 0.8)`;
      waveCtx.fillRect(x, H / 2 - barHeight / 2, barWidth - 1, barHeight);
      x += barWidth;
    }
  }
  draw();
}

function drawSimulatedWaveform() {
  if (!waveCtx || !waveformCanvas) return;
  const W = waveformCanvas.width;
  const H = waveformCanvas.height;
  const bars = 32;
  let time = 0;

  function draw() {
    if (State.get("aiState") !== "listening") return;
    animFrameId = requestAnimationFrame(draw);
    time += 0.05;

    waveCtx.clearRect(0, 0, W, H);
    const barWidth = W / bars;

    for (let i = 0; i < bars; i++) {
      const val = Math.sin(time * 3 + i * 0.4) * 0.3 + Math.sin(time * 7 + i * 0.2) * 0.2 + 0.5;
      const barHeight = val * H * 0.7;
      const hue = 185 + (i / bars) * 40;
      waveCtx.fillStyle = `hsla(${hue}, 100%, 65%, 0.75)`;
      waveCtx.fillRect(
        i * barWidth + 1,
        H / 2 - barHeight / 2,
        barWidth - 2,
        barHeight
      );
    }
  }
  draw();
}
