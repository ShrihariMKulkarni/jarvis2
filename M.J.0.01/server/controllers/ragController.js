/**
 * JARVIS AI OS — RAG Pipeline Controller
 * Retrieval-Augmented Generation: ingest user-provided documents/text,
 * chunk them, generate embeddings via Gemini, store in-memory, and
 * retrieve relevant context via cosine similarity search.
 *
 * Architecture:
 *   User provides data → Chunk → Embed (Gemini) → Store in Vector DB
 *   Query arrives       → Embed → Cosine Similarity → Return top-k chunks
 */

import { Router } from "express";

const router = Router();

// ─── In-Memory Vector Store ───

/**
 * Each document chunk is stored as:
 * {
 *   id: string,
 *   text: string,
 *   embedding: number[],
 *   metadata: { source: string, title: string, chunkIndex: number, totalChunks: number, ingestedAt: string }
 * }
 */
const vectorStore = [];

// Track ingested document summaries
const documentRegistry = [];

// ─── Configuration ───

const CHUNK_SIZE = 500;         // characters per chunk
const CHUNK_OVERLAP = 100;      // overlap between chunks
const TOP_K_DEFAULT = 5;        // default number of results
const EMBEDDING_MODEL = "text-embedding-004";
const GEMINI_EMBED_URL = "https://generativelanguage.googleapis.com/v1beta/models";

// ─── Utility Functions ───

/**
 * Split text into overlapping chunks.
 * Tries to split on sentence boundaries when possible.
 */
function chunkText(text, chunkSize = CHUNK_SIZE, overlap = CHUNK_OVERLAP) {
  if (!text || text.length === 0) return [];
  
  // Clean up whitespace
  const cleaned = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  
  if (cleaned.length <= chunkSize) {
    return [cleaned];
  }

  const chunks = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = Math.min(start + chunkSize, cleaned.length);

    // Try to break at a sentence boundary
    if (end < cleaned.length) {
      const segment = cleaned.slice(start, end);
      const lastSentence = Math.max(
        segment.lastIndexOf(". "),
        segment.lastIndexOf(".\n"),
        segment.lastIndexOf("! "),
        segment.lastIndexOf("? "),
        segment.lastIndexOf("?\n"),
        segment.lastIndexOf("!\n")
      );
      if (lastSentence > chunkSize * 0.3) {
        end = start + lastSentence + 1;
      }
    }

    const chunk = cleaned.slice(start, end).trim();
    if (chunk.length > 0) {
      chunks.push(chunk);
    }

    // Advance with overlap
    start = end - overlap;
    if (start >= cleaned.length) break;
    // Prevent infinite loop
    if (end === start + overlap && end >= cleaned.length) break;
  }

  return chunks;
}

/**
 * Generate embeddings using the Gemini Embedding API.
 * @param {string[]} texts - Array of text strings to embed
 * @param {string} apiKey - Gemini API key
 * @returns {Promise<number[][]>} Array of embedding vectors
 */
async function generateEmbeddings(texts, apiKey) {
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is required for embedding generation");
  }

  const results = [];

  // Batch embed (Gemini supports batch embedding)
  const url = `${GEMINI_EMBED_URL}/${EMBEDDING_MODEL}:batchEmbedContents?key=${apiKey}`;

  // Process in batches of 100 (API limit)
  for (let i = 0; i < texts.length; i += 100) {
    const batch = texts.slice(i, i + 100);

    const body = {
      requests: batch.map((text) => ({
        model: `models/${EMBEDDING_MODEL}`,
        content: { parts: [{ text }] },
        taskType: "RETRIEVAL_DOCUMENT",
      })),
    };

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(
        error?.error?.message || `Gemini Embedding API error: ${response.status}`
      );
    }

    const data = await response.json();
    for (const embedding of data.embeddings || []) {
      results.push(embedding.values);
    }
  }

  return results;
}

/**
 * Generate a single query embedding (uses RETRIEVAL_QUERY task type).
 */
async function generateQueryEmbedding(text, apiKey) {
  const url = `${GEMINI_EMBED_URL}/${EMBEDDING_MODEL}:embedContent?key=${apiKey}`;

  const body = {
    model: `models/${EMBEDDING_MODEL}`,
    content: { parts: [{ text }] },
    taskType: "RETRIEVAL_QUERY",
  };

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      error?.error?.message || `Gemini Embedding API error: ${response.status}`
    );
  }

  const data = await response.json();
  return data.embedding?.values || [];
}

/**
 * Cosine similarity between two vectors.
 */
function cosineSimilarity(a, b) {
  if (a.length !== b.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

// ─── API Routes ───

/**
 * POST /api/rag/ingest
 * Ingest user-provided text or document content into the RAG store.
 * Body: { content: string, source?: string, title?: string, apiKey?: string }
 */
router.post("/ingest", async (req, res) => {
  const { content, source = "user_input", title = "Untitled" } = req.body;
  const apiKey = req.body.apiKey || process.env.GEMINI_API_KEY;

  if (!content || typeof content !== "string") {
    return res.status(400).json({ error: "Missing 'content' string in body" });
  }

  if (!apiKey) {
    return res.status(400).json({ 
      error: "Missing API key. Provide 'apiKey' in body or set GEMINI_API_KEY env var" 
    });
  }

  try {
    // 1. Chunk the text
    const chunks = chunkText(content);
    if (chunks.length === 0) {
      return res.status(400).json({ error: "No content to ingest after processing" });
    }

    // 2. Generate embeddings for all chunks
    const embeddings = await generateEmbeddings(chunks, apiKey);

    // 3. Store in vector store
    const docId = "doc_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
    const ingestedAt = new Date().toISOString();

    const storedChunks = [];
    for (let i = 0; i < chunks.length; i++) {
      const chunkEntry = {
        id: `${docId}_chunk_${i}`,
        text: chunks[i],
        embedding: embeddings[i],
        metadata: {
          docId,
          source,
          title,
          chunkIndex: i,
          totalChunks: chunks.length,
          ingestedAt,
        },
      };
      vectorStore.push(chunkEntry);
      storedChunks.push({
        id: chunkEntry.id,
        textPreview: chunks[i].slice(0, 100) + (chunks[i].length > 100 ? "..." : ""),
        chunkIndex: i,
      });
    }

    // 4. Register the document
    documentRegistry.push({
      id: docId,
      title,
      source,
      chunks: chunks.length,
      totalCharacters: content.length,
      ingestedAt,
    });

    res.json({
      success: true,
      message: `Ingested "${title}" — ${chunks.length} chunks from ${content.length} characters`,
      document: {
        id: docId,
        title,
        source,
        chunks: chunks.length,
        totalCharacters: content.length,
      },
      storedChunks,
    });
  } catch (err) {
    res.status(500).json({ error: `Ingestion failed: ${err.message}` });
  }
});

/**
 * POST /api/rag/search
 * Semantic search over ingested documents.
 * Body: { query: string, topK?: number, apiKey?: string }
 */
router.post("/search", async (req, res) => {
  const { query, topK = TOP_K_DEFAULT } = req.body;
  const apiKey = req.body.apiKey || process.env.GEMINI_API_KEY;

  if (!query || typeof query !== "string") {
    return res.status(400).json({ error: "Missing 'query' string in body" });
  }

  if (!apiKey) {
    return res.status(400).json({ 
      error: "Missing API key. Provide 'apiKey' in body or set GEMINI_API_KEY env var" 
    });
  }

  if (vectorStore.length === 0) {
    return res.json({
      success: true,
      results: [],
      message: "No documents ingested yet. Use 'ingest_knowledge' to add data.",
      count: 0,
    });
  }

  try {
    // 1. Generate query embedding
    const queryEmbedding = await generateQueryEmbedding(query, apiKey);

    // 2. Compute cosine similarity with all stored chunks
    const scored = vectorStore.map((chunk) => ({
      ...chunk,
      score: cosineSimilarity(queryEmbedding, chunk.embedding),
    }));

    // 3. Sort by similarity and take top-k
    scored.sort((a, b) => b.score - a.score);
    const topResults = scored.slice(0, topK);

    // 4. Return results (without embedding vectors to save bandwidth)
    res.json({
      success: true,
      query,
      results: topResults.map((r) => ({
        id: r.id,
        text: r.text,
        score: Math.round(r.score * 10000) / 10000,
        metadata: r.metadata,
      })),
      count: topResults.length,
      totalChunksSearched: vectorStore.length,
    });
  } catch (err) {
    res.status(500).json({ error: `Search failed: ${err.message}` });
  }
});

/**
 * GET /api/rag/documents
 * List all ingested documents.
 */
router.get("/documents", (_req, res) => {
  res.json({
    success: true,
    documents: documentRegistry,
    count: documentRegistry.length,
    totalChunks: vectorStore.length,
  });
});

/**
 * DELETE /api/rag/documents/:docId
 * Remove a document and its chunks from the store.
 */
router.delete("/documents/:docId", (req, res) => {
  const { docId } = req.params;

  const docIndex = documentRegistry.findIndex((d) => d.id === docId);
  if (docIndex === -1) {
    return res.status(404).json({ error: "Document not found" });
  }

  // Remove chunks
  const removedCount = vectorStore.length;
  for (let i = vectorStore.length - 1; i >= 0; i--) {
    if (vectorStore[i].metadata.docId === docId) {
      vectorStore.splice(i, 1);
    }
  }
  const chunksRemoved = removedCount - vectorStore.length;

  // Remove from registry
  const removed = documentRegistry.splice(docIndex, 1)[0];

  res.json({
    success: true,
    message: `Removed "${removed.title}" — ${chunksRemoved} chunks deleted`,
    document: removed,
  });
});

/**
 * DELETE /api/rag/clear
 * Clear all ingested documents.
 */
router.delete("/clear", (_req, res) => {
  const count = documentRegistry.length;
  const chunks = vectorStore.length;
  vectorStore.length = 0;
  documentRegistry.length = 0;

  res.json({
    success: true,
    message: `Cleared ${count} documents and ${chunks} chunks`,
  });
});

/**
 * GET /api/rag/stats
 * Get RAG pipeline statistics.
 */
router.get("/stats", (_req, res) => {
  const sources = {};
  for (const doc of documentRegistry) {
    sources[doc.source] = (sources[doc.source] || 0) + 1;
  }

  res.json({
    success: true,
    stats: {
      totalDocuments: documentRegistry.length,
      totalChunks: vectorStore.length,
      sources,
      embeddingModel: EMBEDDING_MODEL,
      chunkSize: CHUNK_SIZE,
      chunkOverlap: CHUNK_OVERLAP,
    },
  });
});

export default router;
