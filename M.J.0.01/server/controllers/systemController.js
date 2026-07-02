/**
 * JARVIS AI OS — System Controller
 * Execute shell commands, control volume/brightness, open/close apps,
 * and retrieve real system health metrics.
 */

import { Router } from "express";
import { exec } from "child_process";
import { promisify } from "util";
import si from "systeminformation";
import open from "open";

const router = Router();
const execAsync = promisify(exec);

// Safety: maximum command output length
const MAX_OUTPUT = 8192;

// ─── System Stats (Real) ───
router.get("/stats", async (_req, res) => {
  try {
    const [cpu, mem, battery, osInfo, time] = await Promise.all([
      si.currentLoad(),
      si.mem(),
      si.battery(),
      si.osInfo(),
      si.time(),
    ]);

    res.json({
      cpu: {
        usage: Math.round(cpu.currentLoad * 100) / 100,
        cores: cpu.cpus?.length || 0,
      },
      memory: {
        total: mem.total,
        used: mem.used,
        free: mem.free,
        usagePercent: Math.round((mem.used / mem.total) * 10000) / 100,
      },
      battery: {
        percent: battery.percent,
        charging: battery.isCharging,
        timeRemaining: battery.timeRemaining,
        hasBattery: battery.hasBattery,
      },
      os: {
        platform: osInfo.platform,
        distro: osInfo.distro,
        release: osInfo.release,
        hostname: osInfo.hostname,
      },
      uptime: time.uptime,
    });
  } catch (err) {
    res.status(500).json({ error: `Failed to get system stats: ${err.message}` });
  }
});

// ─── Execute Terminal Command ───
router.post("/exec", async (req, res) => {
  const { command } = req.body;
  if (!command || typeof command !== "string") {
    return res.status(400).json({ error: "Missing 'command' string in body" });
  }

  // Block dangerous commands
  const blocked = ["format", "del /s", "rd /s", "rmdir /s", "shutdown", "restart", "reg delete"];
  const lower = command.toLowerCase().trim();
  if (blocked.some((b) => lower.startsWith(b))) {
    return res.status(403).json({ error: "Command blocked for safety" });
  }

  try {
    const { stdout, stderr } = await execAsync(command, {
      timeout: 15000,
      maxBuffer: 1024 * 1024,
      shell: "powershell.exe",
    });

    const output = (stdout || "").slice(0, MAX_OUTPUT);
    const errors = (stderr || "").slice(0, MAX_OUTPUT);

    res.json({ success: true, output, errors });
  } catch (err) {
    res.json({
      success: false,
      output: (err.stdout || "").slice(0, MAX_OUTPUT),
      errors: err.message.slice(0, MAX_OUTPUT),
      exitCode: err.code,
    });
  }
});

// ─── Open Application ───
router.post("/open-app", async (req, res) => {
  const { app: appName } = req.body;
  if (!appName) {
    return res.status(400).json({ error: "Missing 'app' in body" });
  }

  // Common app name to executable mapping (Windows)
  const appMap = {
    notepad: "notepad.exe",
    calculator: "calc.exe",
    paint: "mspaint.exe",
    explorer: "explorer.exe",
    cmd: "cmd.exe",
    powershell: "powershell.exe",
    terminal: "wt.exe",
    "task manager": "taskmgr.exe",
    taskmgr: "taskmgr.exe",
    chrome: "chrome",
    firefox: "firefox",
    edge: "msedge",
    code: "code",
    vscode: "code",
    "visual studio code": "code",
    spotify: "spotify",
    discord: "discord",
    slack: "slack",
    teams: "msteams",
    word: "winword",
    excel: "excel",
    powerpoint: "powerpnt",
  };

  const executable = appMap[appName.toLowerCase()] || appName;

  try {
    await open.openApp(executable);
    res.json({ success: true, message: `Opened ${appName}` });
  } catch {
    // Fallback: try Start-Process via PowerShell
    try {
      await execAsync(`Start-Process "${executable}"`, { shell: "powershell.exe", timeout: 10000 });
      res.json({ success: true, message: `Opened ${appName}` });
    } catch (err2) {
      res.status(500).json({ error: `Could not open ${appName}: ${err2.message}` });
    }
  }
});

// ─── Close Application ───
router.post("/close-app", async (req, res) => {
  const { app: appName } = req.body;
  if (!appName) {
    return res.status(400).json({ error: "Missing 'app' in body" });
  }

  try {
    // Graceful close on Windows via taskkill
    const processName = appName.toLowerCase().endsWith(".exe") ? appName : `${appName}.exe`;
    await execAsync(`taskkill /IM "${processName}" /F`, { shell: "powershell.exe", timeout: 10000 });
    res.json({ success: true, message: `Closed ${appName}` });
  } catch (err) {
    res.status(500).json({ error: `Could not close ${appName}: ${err.message}` });
  }
});

// ─── Volume Control ───
router.post("/volume", async (req, res) => {
  const { action, level } = req.body;

  const commands = {
    mute: `(New-Object -ComObject WScript.Shell).SendKeys([char]173)`,
    unmute: `(New-Object -ComObject WScript.Shell).SendKeys([char]173)`,
    up: `(New-Object -ComObject WScript.Shell).SendKeys([char]175)`,
    down: `(New-Object -ComObject WScript.Shell).SendKeys([char]174)`,
    set: `
      Add-Type -TypeDefinition @"
      using System.Runtime.InteropServices;
      public class Audio {
        [DllImport("user32.dll")] public static extern IntPtr SendMessageW(IntPtr hWnd, int Msg, IntPtr wParam, IntPtr lParam);
      }
"@
      $wshell = New-Object -ComObject WScript.Shell
      # Approximate: press volume keys to reach level
      1..50 | ForEach-Object { $wshell.SendKeys([char]174) }
      1..${Math.round((level || 50) / 2)} | ForEach-Object { $wshell.SendKeys([char]175) }
    `,
  };

  const cmd = commands[action];
  if (!cmd) {
    return res.status(400).json({ error: "Invalid volume action. Use: mute, unmute, up, down, set" });
  }

  try {
    await execAsync(cmd, { shell: "powershell.exe", timeout: 10000 });
    res.json({ success: true, message: `Volume ${action}${level !== undefined ? ` to ${level}%` : ""}` });
  } catch (err) {
    res.status(500).json({ error: `Volume control failed: ${err.message}` });
  }
});

// ─── Brightness Control ───
router.post("/brightness", async (req, res) => {
  const { level } = req.body;
  if (level === undefined || level < 0 || level > 100) {
    return res.status(400).json({ error: "Brightness 'level' must be 0-100" });
  }

  try {
    const cmd = `(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods).WmiSetBrightness(1,${level})`;
    await execAsync(cmd, { shell: "powershell.exe", timeout: 10000 });
    res.json({ success: true, message: `Brightness set to ${level}%` });
  } catch (err) {
    res.status(500).json({ error: `Brightness control failed: ${err.message}` });
  }
});

// ─── Screenshot ───
router.post("/screenshot", async (req, res) => {
  try {
    const timestamp = Date.now();
    const filePath = `${process.env.TEMP || "/tmp"}/jarvis_screenshot_${timestamp}.png`;
    const cmd = `
      Add-Type -AssemblyName System.Windows.Forms
      Add-Type -AssemblyName System.Drawing
      $screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
      $bitmap = New-Object System.Drawing.Bitmap($screen.Width, $screen.Height)
      $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
      $graphics.CopyFromScreen($screen.Location, [System.Drawing.Point]::Empty, $screen.Size)
      $bitmap.Save("${filePath.replace(/\\/g, "\\\\")}")
      $graphics.Dispose()
      $bitmap.Dispose()
      Write-Output "${filePath.replace(/\\/g, "\\\\")}"
    `;
    const { stdout } = await execAsync(cmd, { shell: "powershell.exe", timeout: 15000 });
    res.json({ success: true, filePath: stdout.trim() || filePath });
  } catch (err) {
    res.status(500).json({ error: `Screenshot failed: ${err.message}` });
  }
});

export default router;
