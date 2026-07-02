/**
 * JARVIS AI OS — Tool Registry & Executor
 * Defines available tools for Gemini function calling and routes executions.
 *
 * Architecture:
 *   AI Brain → Tool Router → Tool Manager → APIs / Internal Functions
 */

import * as State from "../state.js";
import * as Server from "../server.js";

// ─── Tool Registry ───

const toolDefinitions = [];
const toolHandlers = new Map();

/**
 * Register a tool with its declaration and handler.
 * @param {object} definition - Gemini function declaration
 * @param {function} handler - Async function to execute the tool
 */
export function registerTool(definition, handler) {
  toolDefinitions.push(definition);
  toolHandlers.set(definition.name, handler);
}

/**
 * Get all tool definitions for Gemini function calling.
 * @returns {Array}
 */
export function getToolDefinitions() {
  return [...toolDefinitions];
}

/**
 * Execute a tool by name with given arguments.
 * @param {string} name - Tool name
 * @param {object} args - Tool arguments
 * @returns {Promise<object>} - Tool result
 */
export async function executeTool(name, args = {}) {
  const handler = toolHandlers.get(name);
  if (!handler) {
    return { error: `Unknown tool: ${name}` };
  }
  try {
    const result = await handler(args);
    return result;
  } catch (err) {
    return { error: `Tool "${name}" failed: ${err.message}` };
  }
}

// ─── Built-in Tools ───

// 1. Get Time
registerTool(
  {
    name: "get_time",
    description: "Get the current time and date",
    parameters: {
      type: "object",
      properties: {
        timezone: {
          type: "string",
          description: "Timezone name (e.g., 'Asia/Kolkata'). Defaults to local timezone.",
        },
      },
    },
  },
  async ({ timezone }) => {
    const now = new Date();
    const options = {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    };
    if (timezone) options.timeZone = timezone;
    return {
      time: now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", ...(timezone ? { timeZone: timezone } : {}) }),
      date: now.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", ...(timezone ? { timeZone: timezone } : {}) }),
      iso: now.toISOString(),
      timestamp: Date.now(),
    };
  }
);

// 2. Calculate
registerTool(
  {
    name: "calculate",
    description: "Evaluate a mathematical expression. Supports basic arithmetic, powers, square roots, trigonometry.",
    parameters: {
      type: "object",
      properties: {
        expression: {
          type: "string",
          description: "The math expression to evaluate (e.g., '247 * 89', 'sqrt(144)', '2^10')",
        },
      },
      required: ["expression"],
    },
  },
  async ({ expression }) => {
    try {
      // Safe math evaluation using Function constructor (limited scope)
      const sanitized = expression
        .replace(/\^/g, "**")
        .replace(/sqrt/gi, "Math.sqrt")
        .replace(/sin/gi, "Math.sin")
        .replace(/cos/gi, "Math.cos")
        .replace(/tan/gi, "Math.tan")
        .replace(/log/gi, "Math.log10")
        .replace(/ln/gi, "Math.log")
        .replace(/pi/gi, "Math.PI")
        .replace(/abs/gi, "Math.abs")
        .replace(/round/gi, "Math.round")
        .replace(/floor/gi, "Math.floor")
        .replace(/ceil/gi, "Math.ceil");

      // Only allow math characters
      if (/[^0-9+\-*/().,%\s\w]/.test(sanitized.replace(/Math\.\w+/g, ""))) {
        return { error: "Invalid expression" };
      }

      const result = new Function(`"use strict"; return (${sanitized})`)();
      return { expression, result: Number(result), formatted: Number(result).toLocaleString() };
    } catch (err) {
      return { error: `Could not evaluate: ${err.message}` };
    }
  }
);

// 3. Get Weather
registerTool(
  {
    name: "get_weather",
    description: "Get current weather information",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  async () => {
    const weather = State.get("weather");
    return {
      temperature: weather.temp,
      unit: "celsius",
      condition: weather.condition,
      humidity: weather.humidity,
      wind_speed: weather.wind,
      wind_unit: "km/h",
    };
  }
);

// 4. Get Tasks
registerTool(
  {
    name: "get_tasks",
    description: "Get the user's current task list",
    parameters: {
      type: "object",
      properties: {
        filter: {
          type: "string",
          enum: ["all", "pending", "completed"],
          description: "Filter tasks by status. Default: 'all'",
        },
      },
    },
  },
  async ({ filter = "all" }) => {
    const goals = State.get("goals") || [];
    return {
      goals: goals.map((g) => ({
        label: g.label,
        current: g.current,
        target: g.target,
        unit: g.unit,
        progress: Math.round((g.current / g.target) * 100) + "%",
      })),
      total: goals.length,
    };
  }
);

// 5. Add Task (now adds to goals)
registerTool(
  {
    name: "add_task",
    description: "Add a new daily goal for the user",
    parameters: {
      type: "object",
      properties: {
        label: { type: "string", description: "The goal label/name" },
        target: { type: "number", description: "Target value to achieve" },
        unit: { type: "string", description: "Unit of measurement (e.g., 'hrs', 'tasks')" },
      },
      required: ["label"],
    },
  },
  async ({ label, target = 1, unit = "" }) => {
    const goals = State.get("goals") || [];
    const newGoal = {
      id: "g" + Date.now(),
      label,
      current: 0,
      target,
      unit,
    };
    State.set("goals", [...goals, newGoal]);
    return { success: true, goal: newGoal, message: `Goal "${label}" added` };
  }
);

// 6. Complete Task
registerTool(
  {
    name: "complete_task",
    description: "Mark a daily goal as completed or update its progress",
    parameters: {
      type: "object",
      properties: {
        label: { type: "string", description: "The goal label to update" },
        progress: { type: "number", description: "New progress value" },
      },
      required: ["label"],
    },
  },
  async ({ label, progress }) => {
    const goals = State.get("goals") || [];
    const goal = goals.find((g) => g.label.toLowerCase().includes(label.toLowerCase()));
    if (!goal) return { error: `Goal "${label}" not found` };
    goal.current = progress ?? goal.target;
    State.set("goals", [...goals]);
    return { success: true, goal, message: `Goal "${goal.label}" updated to ${goal.current}/${goal.target}` };
  }
);

// 7. Start Focus Session
registerTool(
  {
    name: "start_focus",
    description: "Start a Pomodoro focus session",
    parameters: {
      type: "object",
      properties: {
        duration: { type: "number", description: "Duration in minutes. Default: 25" },
      },
    },
  },
  async ({ duration }) => {
    const pomodoro = State.get("pomodoro");
    if (pomodoro.active) return { error: "A focus session is already active" };
    const mins = duration || pomodoro.workDuration / 60;
    State.update("pomodoro", {
      active: true,
      paused: false,
      mode: "work",
      remaining: mins * 60,
      duration: mins * 60,
    });
    return { success: true, message: `Focus session started for ${mins} minutes` };
  }
);

// 8. Stop Focus Session
registerTool(
  {
    name: "stop_focus",
    description: "Stop the current focus session",
    parameters: { type: "object", properties: {} },
  },
  async () => {
    State.update("pomodoro", { active: false, paused: false });
    return { success: true, message: "Focus session stopped" };
  }
);

// 9. Set Timer
registerTool(
  {
    name: "set_timer",
    description: "Set a countdown timer for a specified duration",
    parameters: {
      type: "object",
      properties: {
        minutes: { type: "number", description: "Timer duration in minutes" },
        label: { type: "string", description: "Optional label for the timer" },
      },
      required: ["minutes"],
    },
  },
  async ({ minutes, label }) => {
    // Use pomodoro infrastructure for timer
    State.update("pomodoro", {
      active: true,
      paused: false,
      mode: "work",
      remaining: minutes * 60,
      duration: minutes * 60,
    });
    return { success: true, message: `Timer set for ${minutes} minute${minutes !== 1 ? "s" : ""}${label ? ": " + label : ""}` };
  }
);

// 10. Get Schedule
registerTool(
  {
    name: "get_schedule",
    description: "Get today's calendar events and schedule",
    parameters: { type: "object", properties: {} },
  },
  async () => {
    const events = State.get("events") || [];
    return {
      events: events.map((e) => ({
        title: e.title,
        time: e.time,
        duration: e.duration,
      })),
      count: events.length,
    };
  }
);

// 11. Search Memory
registerTool(
  {
    name: "search_memory",
    description: "Search the user's stored memories and personal information",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query to find relevant memories" },
      },
      required: ["query"],
    },
  },
  async ({ query }) => {
    // Memory search — will be enhanced when memory.js is integrated
    const memories = State.get("memories") || [];
    const lower = query.toLowerCase();
    const results = memories.filter(
      (m) =>
        m.content.toLowerCase().includes(lower) ||
        (m.tags && m.tags.some((t) => t.toLowerCase().includes(lower)))
    );
    return {
      results: results.map((m) => ({ type: m.type, content: m.content, importance: m.importance })),
      count: results.length,
    };
  }
);

// 12. Save Memory
registerTool(
  {
    name: "save_memory",
    description: "Save important information about the user to persistent memory. Use this when the user shares personal preferences, facts, goals, or important details.",
    parameters: {
      type: "object",
      properties: {
        content: { type: "string", description: "The memory content to save" },
        type: {
          type: "string",
          enum: ["preference", "fact", "project", "goal", "habit", "interest", "skill"],
          description: "Type of memory",
        },
        importance: {
          type: "number",
          description: "Importance level from 1-10",
        },
      },
      required: ["content", "type"],
    },
  },
  async ({ content, type, importance = 5 }) => {
    const memories = State.get("memories") || [];
    const newMemory = {
      id: "m" + Date.now(),
      type,
      content,
      context: "voice conversation",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      importance,
      tags: content.toLowerCase().split(/\s+/).filter((w) => w.length > 3),
    };
    State.set("memories", [...memories, newMemory]);

    // Also persist to IndexedDB if available
    if (window._jarvisMemoryEngine) {
      await window._jarvisMemoryEngine.saveMemory(newMemory);
    }

    return { success: true, message: `Memory saved: "${content}"`, id: newMemory.id };
  }
);

// 13. Get System Stats
registerTool(
  {
    name: "get_system_stats",
    description: "Get current system performance metrics (CPU, RAM, battery)",
    parameters: { type: "object", properties: {} },
  },
  async () => {
    // Try real stats from execution server first
    if (Server.isConnected()) {
      try {
        const data = await Server.get("/api/system/stats");
        return {
          cpu_usage: data.cpu.usage + "%",
          ram_usage: data.memory.usagePercent + "%",
          battery: data.battery.percent + "%",
          charging: data.battery.charging,
          online: true,
          os: data.os.distro,
          source: "execution_server",
        };
      } catch { /* fall through to local state */ }
    }
    const sys = State.get("system");
    return {
      cpu_usage: Math.round(sys.cpu) + "%",
      ram_usage: Math.round(sys.ram) + "%",
      battery: Math.round(sys.battery) + "%",
      online: sys.online,
    };
  }
);

// ═══ Phase 3: Execution Layer Tools ═══
// These tools require the local Node.js Execution Server to be running.

// 14. Execute Terminal Command
registerTool(
  {
    name: "execute_terminal",
    description: "Execute a terminal/shell command on the user's computer. Use for system tasks like checking disk space, listing processes, or running scripts. Dangerous commands are blocked.",
    parameters: {
      type: "object",
      properties: {
        command: { type: "string", description: "The shell command to execute (PowerShell on Windows)" },
      },
      required: ["command"],
    },
  },
  async ({ command }) => {
    if (!Server.isConnected()) return { error: "Execution server is offline. Start it with: cd server && npm start" };
    try {
      return await Server.post("/api/system/exec", { command });
    } catch (err) {
      return { error: err.message };
    }
  }
);

// 15. Open Application
registerTool(
  {
    name: "open_application",
    description: "Open an application on the user's desktop. Supports common apps: notepad, calculator, chrome, vscode, spotify, discord, etc.",
    parameters: {
      type: "object",
      properties: {
        app: { type: "string", description: "Application name (e.g., 'notepad', 'chrome', 'vscode', 'spotify')" },
      },
      required: ["app"],
    },
  },
  async ({ app }) => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };
    try {
      return await Server.post("/api/system/open-app", { app });
    } catch (err) {
      return { error: err.message };
    }
  }
);

// 16. Close Application
registerTool(
  {
    name: "close_application",
    description: "Close a running application on the user's desktop.",
    parameters: {
      type: "object",
      properties: {
        app: { type: "string", description: "Application/process name to close (e.g., 'notepad', 'chrome')" },
      },
      required: ["app"],
    },
  },
  async ({ app }) => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };
    try {
      return await Server.post("/api/system/close-app", { app });
    } catch (err) {
      return { error: err.message };
    }
  }
);

// 17. Volume Control
registerTool(
  {
    name: "control_volume",
    description: "Control the system volume. Actions: 'up', 'down', 'mute', 'unmute', or 'set' (with a level 0-100).",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["up", "down", "mute", "unmute", "set"],
          description: "Volume action",
        },
        level: { type: "number", description: "Volume level 0-100 (only for 'set' action)" },
      },
      required: ["action"],
    },
  },
  async ({ action, level }) => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };
    try {
      return await Server.post("/api/system/volume", { action, level });
    } catch (err) {
      return { error: err.message };
    }
  }
);

// 18. Brightness Control
registerTool(
  {
    name: "set_brightness",
    description: "Set the screen brightness level (0-100).",
    parameters: {
      type: "object",
      properties: {
        level: { type: "number", description: "Brightness level from 0 to 100" },
      },
      required: ["level"],
    },
  },
  async ({ level }) => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };
    try {
      return await Server.post("/api/system/brightness", { level });
    } catch (err) {
      return { error: err.message };
    }
  }
);

// 19. Read File
registerTool(
  {
    name: "read_file",
    description: "Read the contents of a file on the user's computer. Only files in Documents, Desktop, and Downloads are accessible.",
    parameters: {
      type: "object",
      properties: {
        filePath: { type: "string", description: "Absolute path to the file to read" },
      },
      required: ["filePath"],
    },
  },
  async ({ filePath }) => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };
    try {
      return await Server.post("/api/files/read", { filePath });
    } catch (err) {
      return { error: err.message };
    }
  }
);

// 20. Write File
registerTool(
  {
    name: "write_file",
    description: "Write content to a file on the user's computer. Only files in Documents, Desktop, and Downloads are accessible.",
    parameters: {
      type: "object",
      properties: {
        filePath: { type: "string", description: "Absolute path to write the file" },
        content: { type: "string", description: "Content to write to the file" },
      },
      required: ["filePath", "content"],
    },
  },
  async ({ filePath, content }) => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };
    try {
      return await Server.post("/api/files/write", { filePath, content });
    } catch (err) {
      return { error: err.message };
    }
  }
);

// 21. List Directory
registerTool(
  {
    name: "list_directory",
    description: "List files and folders in a directory on the user's computer.",
    parameters: {
      type: "object",
      properties: {
        dirPath: { type: "string", description: "Absolute path to the directory to list" },
      },
      required: ["dirPath"],
    },
  },
  async ({ dirPath }) => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };
    try {
      return await Server.post("/api/files/list", { dirPath });
    } catch (err) {
      return { error: err.message };
    }
  }
);

// 22. Search Files
registerTool(
  {
    name: "search_files",
    description: "Search for files by name in a directory on the user's computer.",
    parameters: {
      type: "object",
      properties: {
        dirPath: { type: "string", description: "Directory to search in" },
        query: { type: "string", description: "Search query (matches file names)" },
        extensions: { type: "string", description: "Comma-separated file extensions to filter (e.g., '.txt,.pdf')" },
      },
      required: ["dirPath", "query"],
    },
  },
  async ({ dirPath, query, extensions }) => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };
    try {
      return await Server.post("/api/files/search", { dirPath, query, extensions });
    } catch (err) {
      return { error: err.message };
    }
  }
);

// 23. Create Calendar Event
registerTool(
  {
    name: "create_calendar_event",
    description: "Create a new calendar event.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Event title" },
        time: { type: "string", description: "Event time (e.g., '14:00', '2:30 PM')" },
        duration: { type: "string", description: "Event duration (e.g., '1h', '30m')" },
        date: { type: "string", description: "Event date in YYYY-MM-DD format. Defaults to today." },
      },
      required: ["title", "time"],
    },
  },
  async ({ title, time, duration, date }) => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };
    try {
      return await Server.post("/api/calendar/create", { title, time, duration, date });
    } catch (err) {
      return { error: err.message };
    }
  }
);

// 24. Take Screenshot
registerTool(
  {
    name: "take_screenshot",
    description: "Take a screenshot of the user's screen.",
    parameters: { type: "object", properties: {} },
  },
  async () => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };
    try {
      return await Server.post("/api/system/screenshot", {});
    } catch (err) {
      return { error: err.message };
    }
  }
);

// ═══ RAG Pipeline Tools ═══
// These tools allow JARVIS to learn from user-provided data during conversation.

// 25. Ingest Knowledge (RAG)
registerTool(
  {
    name: "ingest_knowledge",
    description:
      "Store user-provided information, documents, notes, or data into the JARVIS knowledge base for future reference. Use this when the user shares data they want JARVIS to remember and be able to search through later. This goes beyond simple memory — it enables semantic search over larger pieces of text and documents. The user might say things like 'learn this', 'remember this document', 'here is some data for you', 'save this information', or paste large blocks of text.",
    parameters: {
      type: "object",
      properties: {
        content: {
          type: "string",
          description: "The full text content to ingest into the knowledge base",
        },
        title: {
          type: "string",
          description: "A short descriptive title for this knowledge (e.g., 'Meeting Notes July 2', 'Project Requirements', 'Recipe for Pasta')",
        },
        source: {
          type: "string",
          description: "Source label (e.g., 'user_input', 'document', 'notes', 'research', 'conversation')",
        },
      },
      required: ["content", "title"],
    },
  },
  async ({ content, title, source = "user_input" }) => {
    if (!Server.isConnected()) return { error: "Execution server is offline. Start it with: cd server && npm start" };

    // Get the Gemini API key from frontend storage for the server to use
    const apiKey = _getGeminiKey();
    if (!apiKey) return { error: "Gemini API key is required for knowledge ingestion. Configure it in Settings." };

    try {
      return await Server.post("/api/rag/ingest", { content, title, source, apiKey });
    } catch (err) {
      return { error: err.message };
    }
  }
);

// 26. Search Knowledge (RAG)
registerTool(
  {
    name: "search_knowledge",
    description:
      "Search the JARVIS knowledge base for relevant information. Use this when answering questions that might be related to data the user has previously shared or ingested. This performs semantic search, so it finds conceptually related content, not just exact keyword matches.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "The search query to find relevant knowledge",
        },
        topK: {
          type: "number",
          description: "Number of results to return (default: 5)",
        },
      },
      required: ["query"],
    },
  },
  async ({ query, topK = 5 }) => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };

    const apiKey = _getGeminiKey();
    if (!apiKey) return { error: "Gemini API key is required for knowledge search." };

    try {
      return await Server.post("/api/rag/search", { query, topK, apiKey });
    } catch (err) {
      return { error: err.message };
    }
  }
);

// 27. List Ingested Knowledge
registerTool(
  {
    name: "list_knowledge",
    description: "List all documents and data that have been ingested into the JARVIS knowledge base.",
    parameters: { type: "object", properties: {} },
  },
  async () => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };
    try {
      return await Server.get("/api/rag/documents");
    } catch (err) {
      return { error: err.message };
    }
  }
);

// ═══ Utility Tools ═══

// 28. Web Search
registerTool(
  {
    name: "web_search",
    description:
      "Search the web for current information. Use this when the user asks about recent events, facts you're unsure about, or anything requiring up-to-date information.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "The search query",
        },
      },
      required: ["query"],
    },
  },
  async ({ query }) => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };
    try {
      return await Server.post("/api/utils/search", { query });
    } catch (err) {
      return { error: err.message };
    }
  }
);

// 29. Read Clipboard
registerTool(
  {
    name: "read_clipboard",
    description: "Read the current contents of the user's system clipboard.",
    parameters: { type: "object", properties: {} },
  },
  async () => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };
    try {
      return await Server.get("/api/utils/clipboard");
    } catch (err) {
      return { error: err.message };
    }
  }
);

// 30. Write to Clipboard
registerTool(
  {
    name: "write_clipboard",
    description: "Copy text content to the user's system clipboard.",
    parameters: {
      type: "object",
      properties: {
        content: {
          type: "string",
          description: "The text to copy to clipboard",
        },
      },
      required: ["content"],
    },
  },
  async ({ content }) => {
    if (!Server.isConnected()) return { error: "Execution server is offline" };
    try {
      return await Server.post("/api/utils/clipboard", { content });
    } catch (err) {
      return { error: err.message };
    }
  }
);

// ─── Internal Helpers ───

/**
 * Retrieve Gemini API key from frontend storage for server-side operations.
 * @returns {string|null}
 */
function _getGeminiKey() {
  try {
    const stored = localStorage.getItem("jarvis_key_gemini");
    if (!stored) return null;
    const decoded = atob(stored);
    const prefix = "jarvis_key_";
    return decoded.startsWith(prefix) ? decoded.slice(prefix.length) : null;
  } catch {
    return null;
  }
}

