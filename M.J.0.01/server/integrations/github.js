/**
 * JARVIS AI OS — GitHub Integration
 * Read repositories, issues, and recent commits via GitHub REST API.
 */

import { Router } from "express";

const router = Router();

const GITHUB_API = "https://api.github.com";

function getHeaders() {
  const headers = {
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "JARVIS-AI-OS/0.3.0",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

// ─── Get User Repos ───
router.get("/repos", async (req, res) => {
  const { user } = req.query;
  if (!user && !process.env.GITHUB_TOKEN) {
    return res.status(400).json({ error: "Missing 'user' query param or GITHUB_TOKEN" });
  }

  try {
    const url = user
      ? `${GITHUB_API}/users/${user}/repos?sort=updated&per_page=10`
      : `${GITHUB_API}/user/repos?sort=updated&per_page=10`;

    const response = await fetch(url, { headers: getHeaders() });
    if (!response.ok) throw new Error(`GitHub API error: ${response.status}`);

    const repos = await response.json();
    res.json({
      success: true,
      repos: repos.map((r) => ({
        name: r.name,
        fullName: r.full_name,
        description: r.description,
        language: r.language,
        stars: r.stargazers_count,
        forks: r.forks_count,
        url: r.html_url,
        updatedAt: r.updated_at,
        private: r.private,
      })),
      count: repos.length,
    });
  } catch (err) {
    res.status(500).json({ error: `Failed to fetch repos: ${err.message}` });
  }
});

// ─── Get Repo Issues ───
router.get("/issues/:owner/:repo", async (req, res) => {
  const { owner, repo } = req.params;
  const { state = "open" } = req.query;

  try {
    const url = `${GITHUB_API}/repos/${owner}/${repo}/issues?state=${state}&per_page=10`;
    const response = await fetch(url, { headers: getHeaders() });
    if (!response.ok) throw new Error(`GitHub API error: ${response.status}`);

    const issues = await response.json();
    res.json({
      success: true,
      repo: `${owner}/${repo}`,
      issues: issues.map((i) => ({
        number: i.number,
        title: i.title,
        state: i.state,
        author: i.user?.login,
        labels: i.labels?.map((l) => l.name),
        createdAt: i.created_at,
        url: i.html_url,
      })),
      count: issues.length,
    });
  } catch (err) {
    res.status(500).json({ error: `Failed to fetch issues: ${err.message}` });
  }
});

// ─── Get Recent Commits ───
router.get("/commits/:owner/:repo", async (req, res) => {
  const { owner, repo } = req.params;

  try {
    const url = `${GITHUB_API}/repos/${owner}/${repo}/commits?per_page=10`;
    const response = await fetch(url, { headers: getHeaders() });
    if (!response.ok) throw new Error(`GitHub API error: ${response.status}`);

    const commits = await response.json();
    res.json({
      success: true,
      repo: `${owner}/${repo}`,
      commits: commits.map((c) => ({
        sha: c.sha?.slice(0, 7),
        message: c.commit?.message?.split("\n")[0],
        author: c.commit?.author?.name,
        date: c.commit?.author?.date,
        url: c.html_url,
      })),
      count: commits.length,
    });
  } catch (err) {
    res.status(500).json({ error: `Failed to fetch commits: ${err.message}` });
  }
});

// ─── Get Repo Info ───
router.get("/repo/:owner/:repo", async (req, res) => {
  const { owner, repo } = req.params;

  try {
    const url = `${GITHUB_API}/repos/${owner}/${repo}`;
    const response = await fetch(url, { headers: getHeaders() });
    if (!response.ok) throw new Error(`GitHub API error: ${response.status}`);

    const r = await response.json();
    res.json({
      success: true,
      repo: {
        name: r.name,
        fullName: r.full_name,
        description: r.description,
        language: r.language,
        stars: r.stargazers_count,
        forks: r.forks_count,
        issues: r.open_issues_count,
        url: r.html_url,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        defaultBranch: r.default_branch,
        private: r.private,
      },
    });
  } catch (err) {
    res.status(500).json({ error: `Failed to fetch repo: ${err.message}` });
  }
});

export default router;
