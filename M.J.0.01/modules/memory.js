/**
 * JARVIS AI OS — Memory Engine
 * IndexedDB-based persistent memory with 4 stores.
 *
 * Architecture:
 *   Memory Engine ↔ IndexedDB
 *   AI Brain ↔ Memory Engine (context injection + memory extraction)
 */

const DB_NAME = "jarvis-memory";
const DB_VERSION = 1;

let db = null;

// ─── Database Initialization ───

/**
 * Open and initialize the IndexedDB database.
 * @returns {Promise<IDBDatabase>}
 */
export async function initDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => reject(new Error("Failed to open JARVIS memory database"));

    request.onupgradeneeded = (event) => {
      const database = event.target.result;

      // Conversations store
      if (!database.objectStoreNames.contains("conversations")) {
        const convStore = database.createObjectStore("conversations", {
          keyPath: "id",
          autoIncrement: true,
        });
        convStore.createIndex("timestamp", "timestamp", { unique: false });
        convStore.createIndex("tags", "tags", { unique: false, multiEntry: true });
      }

      // Memories store
      if (!database.objectStoreNames.contains("memories")) {
        const memStore = database.createObjectStore("memories", {
          keyPath: "id",
        });
        memStore.createIndex("type", "type", { unique: false });
        memStore.createIndex("importance", "importance", { unique: false });
        memStore.createIndex("tags", "tags", { unique: false, multiEntry: true });
      }

      // Sessions store (focus sessions)
      if (!database.objectStoreNames.contains("sessions")) {
        const sessStore = database.createObjectStore("sessions", {
          keyPath: "id",
          autoIncrement: true,
        });
        sessStore.createIndex("date", "date", { unique: false });
      }

      // Settings store
      if (!database.objectStoreNames.contains("settings")) {
        database.createObjectStore("settings", { keyPath: "key" });
      }
    };

    request.onsuccess = (event) => {
      db = event.target.result;
      // Expose globally for tools.js integration
      window._jarvisMemoryEngine = {
        saveMemory,
        saveConversation,
        searchMemories,
        getRecentConversations,
      };
      resolve(db);
    };
  });
}

// ─── Conversations ───

/**
 * Save a conversation to IndexedDB.
 * @param {object} data
 */
export async function saveConversation(data) {
  if (!db) return;
  const tx = db.transaction("conversations", "readwrite");
  const store = tx.objectStore("conversations");
  const record = {
    timestamp: new Date().toISOString(),
    userInput: data.userInput || "",
    aiResponse: data.aiResponse || "",
    summary: data.summary || "",
    toolsUsed: data.toolsUsed || [],
    duration: data.duration || 0,
    provider: data.provider || "gemini-2.5-flash",
    tokenUsage: data.tokenUsage || { input: 0, output: 0 },
    tags: data.tags || [],
  };
  store.add(record);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Get recent conversations.
 * @param {number} n - Number of recent conversations
 * @returns {Promise<Array>}
 */
export async function getRecentConversations(n = 10) {
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction("conversations", "readonly");
    const store = tx.objectStore("conversations");
    const index = store.index("timestamp");
    const results = [];

    const request = index.openCursor(null, "prev");
    request.onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor && results.length < n) {
        results.push(cursor.value);
        cursor.continue();
      } else {
        resolve(results);
      }
    };
    request.onerror = () => resolve([]);
  });
}

/**
 * Get total conversation count.
 * @returns {Promise<number>}
 */
export async function getConversationCount() {
  if (!db) return 0;
  return new Promise((resolve) => {
    const tx = db.transaction("conversations", "readonly");
    const store = tx.objectStore("conversations");
    const request = store.count();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(0);
  });
}

// ─── Memories ───

/**
 * Save a memory.
 * @param {object} memory
 */
export async function saveMemory(memory) {
  if (!db) return;
  const tx = db.transaction("memories", "readwrite");
  const store = tx.objectStore("memories");

  if (!memory.id) {
    memory.id = "m" + Date.now() + Math.random().toString(36).slice(2, 6);
  }
  if (!memory.createdAt) memory.createdAt = new Date().toISOString();
  memory.updatedAt = new Date().toISOString();

  store.put(memory);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(memory);
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Delete a memory by ID.
 * @param {string} id
 */
export async function deleteMemory(id) {
  if (!db) return;
  const tx = db.transaction("memories", "readwrite");
  tx.objectStore("memories").delete(id);
  return new Promise((resolve) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/**
 * Search memories by query string.
 * @param {string} query
 * @returns {Promise<Array>}
 */
export async function searchMemories(query) {
  if (!db) return [];
  const all = await getAllMemories();
  if (!query) return all;

  const lower = query.toLowerCase();
  return all.filter(
    (m) =>
      m.content?.toLowerCase().includes(lower) ||
      m.type?.toLowerCase().includes(lower) ||
      (m.tags && m.tags.some((t) => t.toLowerCase().includes(lower)))
  );
}

/**
 * Get all memories.
 * @returns {Promise<Array>}
 */
export async function getAllMemories() {
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction("memories", "readonly");
    const store = tx.objectStore("memories");
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => resolve([]);
  });
}

/**
 * Get memory count.
 * @returns {Promise<number>}
 */
export async function getMemoryCount() {
  if (!db) return 0;
  return new Promise((resolve) => {
    const tx = db.transaction("memories", "readonly");
    const request = tx.objectStore("memories").count();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(0);
  });
}

/**
 * Get a compact summary of all memories for system prompt injection.
 * @returns {Promise<string>}
 */
export async function getMemorySummary() {
  const memories = await getAllMemories();
  if (memories.length === 0) return "";

  return memories
    .sort((a, b) => (b.importance || 5) - (a.importance || 5))
    .slice(0, 20)
    .map((m) => `[${m.type}] ${m.content}`)
    .join("; ");
}

// ─── Sessions ───

/**
 * Save a focus session.
 */
export async function saveSession(session) {
  if (!db) return;
  const tx = db.transaction("sessions", "readwrite");
  tx.objectStore("sessions").add({
    ...session,
    date: new Date().toISOString().split("T")[0],
  });
  return new Promise((resolve) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

// ─── Settings ───

/**
 * Get a setting value.
 * @param {string} key
 * @returns {Promise<*>}
 */
export async function getSetting(key) {
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction("settings", "readonly");
    const request = tx.objectStore("settings").get(key);
    request.onsuccess = () => resolve(request.result?.value ?? null);
    request.onerror = () => resolve(null);
  });
}

/**
 * Set a setting value.
 * @param {string} key
 * @param {*} value
 */
export async function setSetting(key, value) {
  if (!db) return;
  const tx = db.transaction("settings", "readwrite");
  tx.objectStore("settings").put({ key, value });
  return new Promise((resolve) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

// ─── Data Management ───

/**
 * Clear all data from all stores.
 */
export async function clearAllData() {
  if (!db) return;
  const stores = ["conversations", "memories", "sessions", "settings"];
  for (const storeName of stores) {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).clear();
    await new Promise((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }
}

/**
 * Export all data as JSON.
 * @returns {Promise<object>}
 */
export async function exportData() {
  const data = {};
  const stores = ["conversations", "memories", "sessions", "settings"];
  for (const storeName of stores) {
    data[storeName] = await new Promise((resolve) => {
      const tx = db.transaction(storeName, "readonly");
      const request = tx.objectStore(storeName).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => resolve([]);
    });
  }
  return data;
}
