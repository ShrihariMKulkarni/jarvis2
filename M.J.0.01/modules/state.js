/**
 * JARVIS AI OS — Global State Manager
 * Simple reactive pub/sub state management with persistence support.
 */

/** @typedef {'idle'|'listening'|'thinking'|'speaking'} AIState */
/** @typedef {'dashboard'|'focus'|'research'|'tools'|'settings'} ActiveView */

const listeners = new Map();

const store = {
  /** @type {AIState} */
  aiState: "idle",

  /** @type {ActiveView} */
  activeView: "dashboard",

  /** Is the settings panel open? */
  settingsOpen: false,

  /** Is focus mode active? */
  focusActive: false,

  /** Current transcript text from voice input */
  transcript: "",

  /** AI response text being displayed */
  aiResponse: "",

  /** User's name (persisted in memory) */
  userName: "",

  /** User preferences */
  preferences: {
    voiceSpeed: 1,
    voicePitch: 1,
    voiceName: "",
    wakeWordEnabled: true,
    continuousListening: false,
    notificationsEnabled: true,
    ambientSound: "none",
    ambientVolume: 0.5,
  },

  /** Pomodoro state */
  pomodoro: {
    active: false,
    paused: false,
    mode: "work", // 'work' | 'break' | 'longBreak'
    remaining: 25 * 60,
    duration: 25 * 60,
    sessionsCompleted: 0,
    workDuration: 25 * 60,
    breakDuration: 5 * 60,
    longBreakDuration: 15 * 60,
    sessionsBeforeLongBreak: 4,
  },

  /** System stats — now populated by real APIs where possible */
  system: {
    cpu: 0,
    ram: 0,
    battery: 100,
    online: true,
  },

  /** Weather — populated by real API or falls back to defaults */
  weather: {
    temp: 28,
    condition: "Partly Cloudy",
    icon: "⛅",
    humidity: 65,
    wind: 12,
  },

  /** Calendar events (persisted) */
  events: [
    { id: "e1", title: "Team Standup", time: "09:30", duration: "30m" },
    { id: "e2", title: "JARVIS Dev Sprint", time: "11:00", duration: "2h" },
    { id: "e3", title: "Code Review", time: "15:00", duration: "1h" },
  ],

  /** Daily goals */
  goals: [
    { id: "g1", label: "Deep Work", current: 3.5, target: 6, unit: "hrs" },
    { id: "g2", label: "Tasks Done", current: 5, target: 8, unit: "" },
    { id: "g3", label: "Focus Sessions", current: 2, target: 4, unit: "" },
  ],

  /** User memories (loaded from IndexedDB) */
  memories: [],

  /** Recent conversations (loaded from IndexedDB) */
  conversations: [],

  /** API keys status */
  apiKeys: {
    gemini: false,
    openweather: false,
  },

  /** Notifications queue */
  notifications: [],
};

/**
 * Get current state value by key.
 * @param {string} key
 */
export function get(key) {
  return store[key];
}

/**
 * Set a state value and notify listeners.
 * @param {string} key
 * @param {*} value
 */
export function set(key, value) {
  const prev = store[key];
  store[key] = value;
  notify(key, value, prev);
}

/**
 * Update a nested state object (shallow merge).
 * @param {string} key
 * @param {object} partial
 */
export function update(key, partial) {
  const prev = { ...store[key] };
  store[key] = { ...store[key], ...partial };
  notify(key, store[key], prev);
}

/**
 * Subscribe to state changes.
 * @param {string} key
 * @param {function} callback - (newValue, oldValue) => void
 * @returns {function} unsubscribe
 */
export function subscribe(key, callback) {
  if (!listeners.has(key)) listeners.set(key, new Set());
  listeners.get(key).add(callback);
  return () => listeners.get(key).delete(callback);
}

/**
 * Notify all subscribers of a key change.
 */
function notify(key, value, prev) {
  const subs = listeners.get(key);
  if (subs) subs.forEach((cb) => cb(value, prev));
}

/**
 * Get the entire store (read-only snapshot).
 */
export function snapshot() {
  return { ...store };
}
