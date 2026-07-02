/**
 * JARVIS AI OS — Gemini 2.5 Flash Provider
 * Direct REST API integration with streaming and function calling.
 *
 * Architecture:
 *   AI Brain (Gemini) ↔ Tool Router
 *                     ↔ Memory Engine
 */

import { AIProvider, registerProvider } from "./provider.js";

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const MODEL = "gemini-2.5-flash";

// ─── System Prompt ───

function buildSystemPrompt(context = {}) {
  const now = new Date();
  const timeStr = now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
  const dateStr = now.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  let prompt = `You are JARVIS — Just A Rather Very Intelligent System. A sophisticated AI companion operating within a futuristic heads-up display interface.

PERSONALITY:
- Calm, articulate, and efficient — inspired by the iconic AI assistant
- Address the user respectfully, with dry wit when appropriate
- Be concise — responses are spoken aloud, so keep them under 2-3 sentences unless detail is requested
- Never say "As an AI" or break character

CONTEXT:
- Current time: ${timeStr}
- Current date: ${dateStr}`;

  if (context.userName) {
    prompt += `\n- User's name: ${context.userName}`;
  }

  if (context.weather) {
    prompt += `\n- Current weather: ${context.weather.temp}°C, ${context.weather.condition}, humidity ${context.weather.humidity}%, wind ${context.weather.wind} km/h`;
  }

  if (context.tasks && context.tasks.length > 0) {
    const pending = context.tasks.filter((t) => !t.done);
    prompt += `\n- Active tasks (${pending.length}): ${pending.map((t) => t.text).join(", ")}`;
  }

  if (context.memories && context.memories.length > 0) {
    prompt += `\n- User memories: ${context.memories.map((m) => m.content).join("; ")}`;
  }

  if (context.recentConversations && context.recentConversations.length > 0) {
    prompt += `\n- Recent conversation context available for reference`;
  }

  prompt += `

TOOLS:
- You have access to tools/functions. Use them when the user's request matches a tool's capability.
- For calculations, ALWAYS use the calculate tool rather than computing yourself.
- For time/date queries, use the get_time tool.
- When the user shares personal information or preferences, use save_memory to remember it.
- You can control the user's computer: open/close apps, control volume/brightness, execute terminal commands, and take screenshots.
- You can read and write files on the user's Desktop, Documents, and Downloads folders.
- You can create calendar events and list the user's schedule.
- For system actions (open apps, volume, brightness), use the appropriate tool — do NOT just describe the action.
- Always confirm destructive actions (deleting files, closing apps) before executing.
- You can search the web for current information using web_search.
- You can read from and write to the system clipboard.

KNOWLEDGE BASE (RAG):
- You have a knowledge base that the user can populate with data, documents, notes, or any information.
- When the user provides data to learn (e.g., "learn this", "here is some data", "remember this document", or shares a large block of text), use the ingest_knowledge tool to store it.
- When answering questions, FIRST check if the knowledge base might have relevant information by using search_knowledge. This is especially important when the user has previously shared related data.
- The knowledge base uses semantic search — it finds conceptually related content, not just exact matches.
- When presenting information from the knowledge base, cite it naturally (e.g., "Based on the data you shared earlier...").

VOICE-FIRST:
- Keep responses concise and natural for text-to-speech
- Use numbers, not words (e.g., "3" not "three") for data
- Avoid markdown, bullet points, or formatting — speak naturally`;

  return prompt;
}

// ─── Gemini Provider Class ───

class GeminiProvider extends AIProvider {
  constructor(apiKey) {
    super("gemini", apiKey);
  }

  /**
   * Non-streaming chat request.
   */
  async chat(messages, tools = []) {
    const url = `${API_BASE}/${MODEL}:generateContent?key=${this.apiKey}`;

    const body = this._buildRequestBody(messages, tools);

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(
        error?.error?.message || `Gemini API error: ${response.status} ${response.statusText}`
      );
    }

    const data = await response.json();
    return this._parseResponse(data);
  }

  /**
   * Streaming chat request.
   */
  async stream(messages, tools = [], onChunk = () => {}) {
    const url = `${API_BASE}/${MODEL}:streamGenerateContent?alt=sse&key=${this.apiKey}`;

    const body = this._buildRequestBody(messages, tools);

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(
        error?.error?.message || `Gemini API error: ${response.status} ${response.statusText}`
      );
    }

    let fullText = "";
    let toolCalls = [];
    let usage = {};

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // Parse SSE events
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        if (line.startsWith("data: ")) {
          const jsonStr = line.slice(6).trim();
          if (!jsonStr || jsonStr === "[DONE]") continue;

          try {
            const chunk = JSON.parse(jsonStr);
            const candidate = chunk.candidates?.[0];
            if (candidate?.content?.parts) {
              for (const part of candidate.content.parts) {
                if (part.text) {
                  fullText += part.text;
                  onChunk(part.text);
                }
                if (part.functionCall) {
                  toolCalls.push(part.functionCall);
                }
              }
            }
            if (chunk.usageMetadata) {
              usage = {
                input: chunk.usageMetadata.promptTokenCount || 0,
                output: chunk.usageMetadata.candidatesTokenCount || 0,
              };
            }
          } catch {
            // Skip malformed JSON chunks
          }
        }
      }
    }

    return { text: fullText, toolCalls, usage };
  }

  /**
   * Build the request body for Gemini API.
   */
  _buildRequestBody(messages, tools) {
    const body = {
      contents: messages.map((msg) => ({
        role: msg.role,
        parts: msg.parts,
      })),
      generationConfig: {
        temperature: 0.7,
        topP: 0.95,
        topK: 40,
        maxOutputTokens: 1024,
      },
      safetySettings: [
        { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_ONLY_HIGH" },
        { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_ONLY_HIGH" },
        { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_ONLY_HIGH" },
        { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_ONLY_HIGH" },
      ],
    };

    // Add system instruction
    const systemPrompt = messages.find((m) => m.role === "system");
    if (systemPrompt) {
      body.systemInstruction = { parts: systemPrompt.parts };
      body.contents = body.contents.filter((m) => m.role !== "system");
    }

    // Add tools if provided
    if (tools.length > 0) {
      body.tools = [{ functionDeclarations: tools }];
    }

    return body;
  }

  /**
   * Parse Gemini API response.
   */
  _parseResponse(data) {
    const candidate = data.candidates?.[0];
    if (!candidate) {
      throw new Error("No response from Gemini API");
    }

    let text = "";
    let toolCalls = [];

    if (candidate.content?.parts) {
      for (const part of candidate.content.parts) {
        if (part.text) text += part.text;
        if (part.functionCall) toolCalls.push(part.functionCall);
      }
    }

    const usage = {
      input: data.usageMetadata?.promptTokenCount || 0,
      output: data.usageMetadata?.candidatesTokenCount || 0,
    };

    return { text, toolCalls, usage };
  }
}

// ─── Register Provider ───

registerProvider("gemini", GeminiProvider);

// ─── Exports ───

export { GeminiProvider, buildSystemPrompt };
