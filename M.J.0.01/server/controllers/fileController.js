/**
 * JARVIS AI OS — File Controller
 * Safe file system operations within allowed directories.
 */

import { Router } from "express";
import fs from "fs/promises";
import path from "path";
import { existsSync, statSync } from "fs";

const router = Router();

/**
 * Get allowed directories from env, or default to user's common folders.
 */
function getAllowedDirs() {
  if (process.env.ALLOWED_DIRS) {
    return process.env.ALLOWED_DIRS.split(",").map((d) => d.trim());
  }
  // Default: user's home directories
  const home = process.env.USERPROFILE || process.env.HOME || "";
  return [
    path.join(home, "Documents"),
    path.join(home, "Desktop"),
    path.join(home, "Downloads"),
  ];
}

/**
 * Check if a path is within allowed directories.
 */
function isPathAllowed(targetPath) {
  const resolved = path.resolve(targetPath);
  const allowed = getAllowedDirs();
  return allowed.some((dir) => resolved.startsWith(path.resolve(dir)));
}

// ─── Read File ───
router.post("/read", async (req, res) => {
  const { filePath } = req.body;
  if (!filePath) {
    return res.status(400).json({ error: "Missing 'filePath'" });
  }

  const resolved = path.resolve(filePath);
  if (!isPathAllowed(resolved)) {
    return res.status(403).json({ error: "Access denied: path is outside allowed directories" });
  }

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      return res.status(400).json({ error: "Path is not a file" });
    }
    // Limit read size to 512KB
    if (stat.size > 512 * 1024) {
      return res.status(413).json({ error: "File too large (max 512KB)" });
    }

    const content = await fs.readFile(resolved, "utf-8");
    res.json({
      success: true,
      filePath: resolved,
      content,
      size: stat.size,
      modified: stat.mtime.toISOString(),
    });
  } catch (err) {
    res.status(500).json({ error: `Failed to read file: ${err.message}` });
  }
});

// ─── Write File ───
router.post("/write", async (req, res) => {
  const { filePath, content } = req.body;
  if (!filePath || content === undefined) {
    return res.status(400).json({ error: "Missing 'filePath' or 'content'" });
  }

  const resolved = path.resolve(filePath);
  if (!isPathAllowed(resolved)) {
    return res.status(403).json({ error: "Access denied: path is outside allowed directories" });
  }

  try {
    // Ensure parent directory exists
    await fs.mkdir(path.dirname(resolved), { recursive: true });
    await fs.writeFile(resolved, content, "utf-8");
    const stat = await fs.stat(resolved);
    res.json({
      success: true,
      filePath: resolved,
      size: stat.size,
      message: `File written: ${path.basename(resolved)}`,
    });
  } catch (err) {
    res.status(500).json({ error: `Failed to write file: ${err.message}` });
  }
});

// ─── List Directory ───
router.post("/list", async (req, res) => {
  const { dirPath } = req.body;
  if (!dirPath) {
    return res.status(400).json({ error: "Missing 'dirPath'" });
  }

  const resolved = path.resolve(dirPath);
  if (!isPathAllowed(resolved)) {
    return res.status(403).json({ error: "Access denied: path is outside allowed directories" });
  }

  try {
    const entries = await fs.readdir(resolved, { withFileTypes: true });
    const items = entries.slice(0, 200).map((entry) => {
      const fullPath = path.join(resolved, entry.name);
      let size = 0;
      try {
        if (entry.isFile()) size = statSync(fullPath).size;
      } catch { /* skip */ }

      return {
        name: entry.name,
        type: entry.isDirectory() ? "directory" : "file",
        size,
        path: fullPath,
      };
    });

    res.json({ success: true, dirPath: resolved, items, count: items.length });
  } catch (err) {
    res.status(500).json({ error: `Failed to list directory: ${err.message}` });
  }
});

// ─── Search Files ───
router.post("/search", async (req, res) => {
  const { dirPath, query, extensions } = req.body;
  if (!dirPath || !query) {
    return res.status(400).json({ error: "Missing 'dirPath' or 'query'" });
  }

  const resolved = path.resolve(dirPath);
  if (!isPathAllowed(resolved)) {
    return res.status(403).json({ error: "Access denied: path is outside allowed directories" });
  }

  const results = [];
  const maxResults = 50;
  const ext = extensions ? extensions.split(",").map((e) => e.trim().toLowerCase()) : null;

  async function searchDir(dir, depth = 0) {
    if (depth > 5 || results.length >= maxResults) return;
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (results.length >= maxResults) break;
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules") {
          if (entry.name.toLowerCase().includes(query.toLowerCase())) {
            results.push({ name: entry.name, type: "directory", path: fullPath });
          }
          await searchDir(fullPath, depth + 1);
        } else if (entry.isFile()) {
          const matchesExt = !ext || ext.some((e) => entry.name.toLowerCase().endsWith(e));
          if (matchesExt && entry.name.toLowerCase().includes(query.toLowerCase())) {
            results.push({ name: entry.name, type: "file", path: fullPath });
          }
        }
      }
    } catch { /* permission denied, skip */ }
  }

  await searchDir(resolved);
  res.json({ success: true, query, results, count: results.length });
});

// ─── Delete File ───
router.post("/delete", async (req, res) => {
  const { filePath } = req.body;
  if (!filePath) {
    return res.status(400).json({ error: "Missing 'filePath'" });
  }

  const resolved = path.resolve(filePath);
  if (!isPathAllowed(resolved)) {
    return res.status(403).json({ error: "Access denied: path is outside allowed directories" });
  }

  try {
    const stat = await fs.stat(resolved);
    if (stat.isDirectory()) {
      return res.status(400).json({ error: "Cannot delete directories via this endpoint" });
    }
    await fs.unlink(resolved);
    res.json({ success: true, message: `Deleted: ${path.basename(resolved)}` });
  } catch (err) {
    res.status(500).json({ error: `Failed to delete file: ${err.message}` });
  }
});

export default router;
