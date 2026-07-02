/**
 * JARVIS AI OS — Execution Server
 * Local Node.js server providing system control, file operations,
 * RAG pipeline, and third-party API proxies for the JARVIS frontend.
 *
 * Phase 3: Execution Layer + RAG Pipeline
 */

import "dotenv/config";
import express from "express";
import cors from "cors";
import { createServer } from "http";
import { WebSocketServer } from "ws";

import systemRouter from "./controllers/systemController.js";
import fileRouter from "./controllers/fileController.js";
import ragRouter from "./controllers/ragController.js";
import utilityRouter from "./controllers/utilityController.js";
import calendarRouter from "./integrations/calendar.js";
import githubRouter from "./integrations/github.js";

const PORT = process.env.PORT || 3001;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";

const app = express();

// ─── Middleware ───
app.use(cors({ origin: ALLOWED_ORIGIN }));
app.use(express.json({ limit: "10mb" })); // Increased for document ingestion

// ─── Health Check ───
app.get("/api/health", (_req, res) => {
  res.json({
    status: "online",
    name: "JARVIS Execution Server",
    version: "0.3.1",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// ─── API Routes ───
app.use("/api/system", systemRouter);
app.use("/api/files", fileRouter);
app.use("/api/rag", ragRouter);
app.use("/api/utils", utilityRouter);
app.use("/api/calendar", calendarRouter);
app.use("/api/github", githubRouter);

// ─── 404 Catch ───
app.use((_req, res) => {
  res.status(404).json({ error: "Endpoint not found" });
});

// ─── Error Handler ───
app.use((err, _req, res, _next) => {
  console.error("[JARVIS Server] Error:", err.message);
  res.status(500).json({ error: err.message || "Internal server error" });
});

// ─── HTTP + WebSocket Server ───
const httpServer = createServer(app);

const wss = new WebSocketServer({ server: httpServer, path: "/ws" });

wss.on("connection", (ws) => {
  console.log("[JARVIS WS] Client connected");

  ws.on("message", async (data) => {
    try {
      const msg = JSON.parse(data.toString());
      // Echo for now — will be used for real-time system events later
      ws.send(JSON.stringify({ type: "ack", id: msg.id, timestamp: Date.now() }));
    } catch {
      ws.send(JSON.stringify({ type: "error", message: "Invalid JSON" }));
    }
  });

  ws.on("close", () => {
    console.log("[JARVIS WS] Client disconnected");
  });

  // Send welcome message
  ws.send(JSON.stringify({
    type: "connected",
    message: "JARVIS Execution Server online",
    version: "0.3.1",
  }));
});

// ─── Start ───
httpServer.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════╗
║   J.A.R.V.I.S  EXECUTION  SERVER  v0.3.1    ║
╠══════════════════════════════════════════════╣
║  HTTP:  http://localhost:${PORT}               ║
║  WS:    ws://localhost:${PORT}/ws              ║
║  CORS:  ${String(ALLOWED_ORIGIN).padEnd(35)}║
║  RAG:   /api/rag (knowledge pipeline)        ║
╚══════════════════════════════════════════════╝
  `);
});
