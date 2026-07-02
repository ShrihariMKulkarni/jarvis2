/**
 * JARVIS AI OS — AI Provider Abstraction Layer
 * Base provider interface with pluggable architecture.
 *
 * Architecture:
 *   User speaks → Voice Engine → AI Brain (Provider) → Tool Router → Response
 */

// ─── Key Storage ───

const KEY_PREFIX = "jarvis_key_";

/**
 * Store an API key with basic obfuscation (base64 + prefix).
 * @param {string} provider - Provider name (e.g., "gemini")
 * @param {string} key - The API key
 */
export function storeAPIKey(provider, key) {
  if (!key) {
    localStorage.removeItem(KEY_PREFIX + provider);
    return;
  }
  const encoded = btoa(KEY_PREFIX + key);
  localStorage.setItem(KEY_PREFIX + provider, encoded);
}

/**
 * Retrieve an API key.
 * @param {string} provider
 * @returns {string|null}
 */
export function getAPIKey(provider) {
  const stored = localStorage.getItem(KEY_PREFIX + provider);
  if (!stored) return null;
  try {
    const decoded = atob(stored);
    return decoded.startsWith(KEY_PREFIX) ? decoded.slice(KEY_PREFIX.length) : null;
  } catch {
    return null;
  }
}

/**
 * Check if a provider has an API key configured.
 * @param {string} provider
 * @returns {boolean}
 */
export function hasAPIKey(provider) {
  return !!getAPIKey(provider);
}

/**
 * Clear all stored API keys.
 */
export function clearAllKeys() {
  const keysToRemove = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith(KEY_PREFIX)) {
      keysToRemove.push(key);
    }
  }
  keysToRemove.forEach((k) => localStorage.removeItem(k));
}

// ─── Base Provider Class ───

/**
 * Abstract AI Provider base class.
 * All providers must implement chat() and stream().
 */
export class AIProvider {
  constructor(name, apiKey) {
    if (new.target === AIProvider) {
      throw new Error("AIProvider is abstract and cannot be instantiated directly.");
    }
    this.name = name;
    this.apiKey = apiKey;
  }

  /**
   * Send a chat request and get a complete response.
   * @param {Array} messages - Conversation history [{role, parts}]
   * @param {Array} tools - Tool declarations for function calling
   * @returns {Promise<{text: string, toolCalls: Array, usage: object}>}
   */
  async chat(messages, tools = []) {
    throw new Error("chat() must be implemented by provider subclass.");
  }

  /**
   * Send a chat request and stream the response.
   * @param {Array} messages - Conversation history
   * @param {Array} tools - Tool declarations
   * @param {function} onChunk - Callback for each text chunk
   * @returns {Promise<{text: string, toolCalls: Array, usage: object}>}
   */
  async stream(messages, tools = [], onChunk = () => {}) {
    throw new Error("stream() must be implemented by provider subclass.");
  }

  /**
   * Test the connection with a simple prompt.
   * @returns {Promise<{success: boolean, message: string}>}
   */
  async testConnection() {
    try {
      const result = await this.chat([
        { role: "user", parts: [{ text: "Say 'Connection successful' in exactly those words." }] },
      ]);
      return { success: true, message: result.text || "Connected" };
    } catch (err) {
      return { success: false, message: err.message || "Connection failed" };
    }
  }
}

// ─── Provider Registry ───

const providers = new Map();

/**
 * Register a provider class.
 * @param {string} name
 * @param {typeof AIProvider} ProviderClass
 */
export function registerProvider(name, ProviderClass) {
  providers.set(name, ProviderClass);
}

/**
 * Create a provider instance.
 * @param {string} name - Provider name (e.g., "gemini")
 * @param {string} [apiKey] - API key (if not provided, will attempt to load from storage)
 * @returns {AIProvider}
 */
export function createProvider(name, apiKey) {
  const ProviderClass = providers.get(name);
  if (!ProviderClass) {
    throw new Error(`Unknown AI provider: "${name}". Available: ${[...providers.keys()].join(", ")}`);
  }
  const key = apiKey || getAPIKey(name);
  if (!key) {
    throw new Error(`No API key found for provider "${name}". Please configure it in Settings.`);
  }
  return new ProviderClass(key);
}

/**
 * Get list of available provider names.
 * @returns {string[]}
 */
export function getAvailableProviders() {
  return [...providers.keys()];
}
