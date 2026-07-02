/**
 * JARVIS AI OS — Google Calendar Integration
 * Placeholder routes for Google Calendar API integration.
 * Full OAuth flow will be implemented when credentials are provided.
 */

import { Router } from "express";

const router = Router();

// In-memory events store (will be replaced with Google Calendar API)
let localEvents = [
  { id: "e1", title: "Team Standup", time: "09:30", duration: "30m", date: new Date().toISOString().split("T")[0] },
  { id: "e2", title: "JARVIS Dev Sprint", time: "11:00", duration: "2h", date: new Date().toISOString().split("T")[0] },
  { id: "e3", title: "Code Review", time: "15:00", duration: "1h", date: new Date().toISOString().split("T")[0] },
];

// ─── Get Today's Schedule ───
router.get("/today", (_req, res) => {
  const today = new Date().toISOString().split("T")[0];
  const events = localEvents.filter((e) => e.date === today);
  res.json({
    success: true,
    date: today,
    events,
    count: events.length,
    source: process.env.GOOGLE_CLIENT_ID ? "google" : "local",
  });
});

// ─── Get Schedule by Date ───
router.get("/date/:date", (req, res) => {
  const { date } = req.params;
  const events = localEvents.filter((e) => e.date === date);
  res.json({ success: true, date, events, count: events.length });
});

// ─── Create Event ───
router.post("/create", (req, res) => {
  const { title, time, duration, date } = req.body;
  if (!title || !time) {
    return res.status(400).json({ error: "Missing 'title' or 'time'" });
  }

  const newEvent = {
    id: "e" + Date.now(),
    title,
    time,
    duration: duration || "1h",
    date: date || new Date().toISOString().split("T")[0],
  };

  localEvents.push(newEvent);
  res.json({ success: true, event: newEvent, message: `Event "${title}" created at ${time}` });
});

// ─── Delete Event ───
router.delete("/:id", (req, res) => {
  const { id } = req.params;
  const index = localEvents.findIndex((e) => e.id === id);
  if (index === -1) {
    return res.status(404).json({ error: "Event not found" });
  }

  const removed = localEvents.splice(index, 1)[0];
  res.json({ success: true, message: `Event "${removed.title}" deleted` });
});

// ─── Upcoming Week Summary ───
router.get("/week", (_req, res) => {
  const now = new Date();
  const weekFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const events = localEvents.filter((e) => {
    const d = new Date(e.date);
    return d >= now && d <= weekFromNow;
  });
  res.json({
    success: true,
    from: now.toISOString().split("T")[0],
    to: weekFromNow.toISOString().split("T")[0],
    events,
    count: events.length,
  });
});

export default router;
