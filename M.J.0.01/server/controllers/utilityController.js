/**
 * JARVIS AI OS — Clipboard & Web Search Controller
 * Provides clipboard access and web search proxy for the JARVIS frontend.
 */

import { Router } from "express";
import { exec } from "child_process";
import { promisify } from "util";

const router = Router();
const execAsync = promisify(exec);

// ─── Clipboard Read ───
router.get("/clipboard", async (_req, res) => {
  try {
    const { stdout } = await execAsync("Get-Clipboard", {
      shell: "powershell.exe",
      timeout: 5000,
    });
    res.json({ success: true, content: stdout.trim() });
  } catch (err) {
    res.status(500).json({ error: `Clipboard read failed: ${err.message}` });
  }
});

// ─── Clipboard Write ───
router.post("/clipboard", async (req, res) => {
  const { content } = req.body;
  if (!content && content !== "") {
    return res.status(400).json({ error: "Missing 'content' in body" });
  }

  try {
    // Escape the content for PowerShell
    const escaped = content.replace(/'/g, "''");
    await execAsync(`Set-Clipboard -Value '${escaped}'`, {
      shell: "powershell.exe",
      timeout: 5000,
    });
    res.json({ success: true, message: "Content copied to clipboard" });
  } catch (err) {
    res.status(500).json({ error: `Clipboard write failed: ${err.message}` });
  }
});

// ─── Web Search (via DuckDuckGo Instant Answer API) ───
router.post("/search", async (req, res) => {
  const { query } = req.body;
  if (!query) {
    return res.status(400).json({ error: "Missing 'query' in body" });
  }

  try {
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const response = await fetch(url, {
      headers: { "User-Agent": "JARVIS-AI-OS/0.3.0" },
    });

    if (!response.ok) {
      throw new Error(`Search API error: ${response.status}`);
    }

    const data = await response.json();

    // Build results from DuckDuckGo response
    const results = [];

    // Abstract (main answer)
    if (data.Abstract) {
      results.push({
        title: data.Heading || query,
        snippet: data.Abstract,
        url: data.AbstractURL || "",
        source: data.AbstractSource || "DuckDuckGo",
      });
    }

    // Answer (instant answer)
    if (data.Answer) {
      results.push({
        title: "Instant Answer",
        snippet: data.Answer,
        url: "",
        source: "DuckDuckGo",
      });
    }

    // Related topics
    if (data.RelatedTopics) {
      for (const topic of data.RelatedTopics.slice(0, 5)) {
        if (topic.Text) {
          results.push({
            title: topic.Text.split(" - ")[0] || "",
            snippet: topic.Text,
            url: topic.FirstURL || "",
            source: "DuckDuckGo",
          });
        }
      }
    }

    // Definition
    if (data.Definition) {
      results.push({
        title: "Definition",
        snippet: data.Definition,
        url: data.DefinitionURL || "",
        source: data.DefinitionSource || "DuckDuckGo",
      });
    }

    res.json({
      success: true,
      query,
      results,
      count: results.length,
      type: data.Type || "unknown",
    });
  } catch (err) {
    res.status(500).json({ error: `Search failed: ${err.message}` });
  }
});

export default router;
