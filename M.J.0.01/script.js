/**
 * JARVIS AI OS — Main Entry Point
 * Canvas animation engine + module initialization.
 * Phase 2: Memory engine init, onboarding flow, AI provider loading.
 */

import * as State from "./modules/state.js";
import * as HUD from "./modules/hud.js";
import * as Dashboard from "./modules/dashboard.js";
import * as Voice from "./modules/voice.js";
import * as Notifications from "./modules/notifications.js";
import * as Focus from "./modules/focus.js";
import * as Navigation from "./modules/navigation.js";
import * as Settings from "./modules/settings.js";
import * as Memory from "./modules/memory.js";
import * as Onboarding from "./modules/onboarding.js";
import * as Server from "./modules/server.js";

// ─── Constants ───
const TWO_PI = Math.PI * 2;
const DPR_CAP = 2;

// ─── Canvas State ───
const state = {
  width: 0,
  height: 0,
  dpr: 1,
  cx: 0,
  cy: 0,
  time: 0,
  pointer: { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, active: false },
  stars: [],
  traces: [],
  nodes: [],
  links: [],
  particles: [],
};

const canvases = {
  stars: document.getElementById("starfield"),
  circuitry: document.getElementById("circuitry"),
  core: document.getElementById("neural-core"),
};

const ctx = {
  stars: canvases.stars.getContext("2d", { alpha: true }),
  circuitry: canvases.circuitry.getContext("2d", { alpha: true }),
  core: canvases.core.getContext("2d", { alpha: true }),
};

const coreShell = document.querySelector(".core-shell");
const cursorAura = document.querySelector(".cursor-aura");

// ─── Utility Functions ───

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function resizeCanvas(canvas, context) {
  canvas.width = Math.floor(state.width * state.dpr);
  canvas.height = Math.floor(state.height * state.dpr);
  canvas.style.width = `${state.width}px`;
  canvas.style.height = `${state.height}px`;
  context.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
}

// ─── Scene Setup ───

function measure() {
  state.width = window.innerWidth;
  state.height = window.innerHeight;
  state.dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
  state.cx = state.width * 0.5;
  state.cy = state.height * 0.5;

  resizeCanvas(canvases.stars, ctx.stars);
  resizeCanvas(canvases.circuitry, ctx.circuitry);
  resizeCanvas(canvases.core, ctx.core);

  buildScene();
}

function buildScene() {
  const area = state.width * state.height;
  const starCount = clamp(Math.floor(area / 2600), 220, 820);
  const traceCount = clamp(Math.floor(area / 36000), 18, 52);
  const coreRadius = Math.min(state.width, state.height) * (state.width < 760 ? 0.2 : 0.18);
  const nodeCount = clamp(Math.floor(coreRadius * 1.2), 120, 360);
  const particleCount = clamp(Math.floor(coreRadius * 0.92), 100, 320);

  state.stars = Array.from({ length: starCount }, () => ({
    x: Math.random() * state.width,
    y: Math.random() * state.height,
    z: rand(0.15, 1),
    r: rand(0.35, 1.35),
    twinkle: rand(0.4, 1),
    phase: rand(0, TWO_PI),
  }));

  state.traces = Array.from({ length: traceCount }, () => createTrace());
  state.nodes = Array.from({ length: nodeCount }, () => createNode(coreRadius));
  state.particles = Array.from({ length: particleCount }, () => createCoreParticle(coreRadius));
  state.links = buildLinks(coreRadius);
}

function createTrace() {
  const horizontal = Math.random() > 0.5;
  const length = rand(80, Math.min(state.width, state.height) * 0.36);
  const x = rand(-40, state.width + 40);
  const y = rand(-40, state.height + 40);
  const segments = Math.floor(rand(3, 7));
  const points = [{ x, y }];
  let px = x;
  let py = y;

  for (let i = 0; i < segments; i += 1) {
    const step = length / segments;
    if ((i + Number(horizontal)) % 2 === 0) {
      px += rand(-step, step);
    } else {
      py += rand(-step, step);
    }
    points.push({ x: px, y: py });
  }

  return {
    points,
    speed: rand(0.18, 0.62),
    pulse: rand(0, 1),
    alpha: rand(0.08, 0.22),
  };
}

function createNode(radius) {
  const ringBias = Math.random();
  const angle = rand(0, TWO_PI);
  const distance = Math.pow(Math.random(), ringBias > 0.72 ? 0.28 : 0.62) * radius;

  return {
    angle,
    distance,
    baseDistance: distance,
    size: rand(0.9, 2.6) * (ringBias > 0.84 ? 1.35 : 1),
    speed: rand(-0.0016, 0.0016),
    pulse: rand(0, TWO_PI),
    blink: rand(0.25, 1),
    layer: rand(0.65, 1.25),
    colorMix: Math.random(),
    x: state.cx,
    y: state.cy,
  };
}

function createCoreParticle(radius) {
  return {
    angle: rand(0, TWO_PI),
    radius: rand(radius * 0.16, radius * 1.12),
    speed: rand(-0.003, 0.003),
    size: rand(0.6, 1.9),
    phase: rand(0, TWO_PI),
    drift: rand(0.2, 1),
  };
}

function buildLinks(radius) {
  const links = [];
  const maxDistance = radius * 0.2;

  for (let i = 0; i < state.nodes.length; i += 1) {
    const a = state.nodes[i];
    const candidates = [];

    for (let j = i + 1; j < state.nodes.length; j += 1) {
      const b = state.nodes[j];
      const dx = Math.cos(a.angle) * a.distance - Math.cos(b.angle) * b.distance;
      const dy = Math.sin(a.angle) * a.distance - Math.sin(b.angle) * b.distance;
      const dist = Math.hypot(dx, dy);
      if (dist < maxDistance) candidates.push({ j, dist });
    }

    candidates
      .sort((p, q) => p.dist - q.dist)
      .slice(0, Math.random() > 0.78 ? 3 : 2)
      .forEach((candidate) => {
        links.push({
          a: i,
          b: candidate.j,
          dist: candidate.dist,
          phase: rand(0, TWO_PI),
          speed: rand(0.008, 0.022),
        });
      });
  }

  return links.slice(0, 800);
}

// ─── Pointer Tracking ───

function updatePointer(event) {
  state.pointer.tx = event.clientX / state.width;
  state.pointer.ty = event.clientY / state.height;
  state.pointer.active = true;
}

// ─── Draw Functions ───

function drawStars(time) {
  const context = ctx.stars;
  context.clearRect(0, 0, state.width, state.height);
  context.save();
  context.globalCompositeOperation = "lighter";

  const parallaxX = (state.pointer.x - 0.5) * 18;
  const parallaxY = (state.pointer.y - 0.5) * 18;

  for (const star of state.stars) {
    star.y += 0.018 + star.z * 0.035;
    if (star.y > state.height + 4) {
      star.y = -4;
      star.x = Math.random() * state.width;
    }

    const glow = 0.35 + Math.sin(time * star.twinkle + star.phase) * 0.28;
    const x = star.x + parallaxX * star.z;
    const y = star.y + parallaxY * star.z;
    context.beginPath();
    context.fillStyle = `rgba(185, 244, 255, ${0.18 + glow * 0.48})`;
    context.arc(x, y, star.r, 0, TWO_PI);
    context.fill();
  }

  context.restore();
}

function drawCircuitry(time) {
  const context = ctx.circuitry;
  context.clearRect(0, 0, state.width, state.height);
  context.save();
  context.lineWidth = 1;
  context.globalCompositeOperation = "lighter";

  for (const trace of state.traces) {
    trace.pulse = (trace.pulse + trace.speed * 0.004) % 1;
    context.beginPath();
    trace.points.forEach((point, index) => {
      if (index === 0) context.moveTo(point.x, point.y);
      else context.lineTo(point.x, point.y);
    });
    context.strokeStyle = `rgba(0, 229, 255, ${trace.alpha})`;
    context.stroke();

    const flattened = trace.points;
    const targetIndex = Math.floor(trace.pulse * (flattened.length - 1));
    const a = flattened[targetIndex];
    const b = flattened[Math.min(targetIndex + 1, flattened.length - 1)];
    const local = trace.pulse * (flattened.length - 1) - targetIndex;
    const x = a.x + (b.x - a.x) * local;
    const y = a.y + (b.y - a.y) * local;
    const shimmer = 0.35 + Math.sin(time * 2 + trace.pulse * TWO_PI) * 0.25;

    context.beginPath();
    context.fillStyle = `rgba(122, 92, 255, ${0.35 + shimmer})`;
    context.arc(x, y, 1.8, 0, TWO_PI);
    context.fill();
  }

  context.restore();
}

function updateNodes(time, radius) {
  const pointerX = (state.pointer.x - 0.5) * 2;
  const pointerY = (state.pointer.y - 0.5) * 2;

  for (const node of state.nodes) {
    node.angle += node.speed;
    const breathe = Math.sin(time * 0.8 + node.pulse) * 8;
    const depth = node.layer;
    const react = Math.max(0, 1 - node.distance / radius);
    const x = Math.cos(node.angle) * (node.baseDistance + breathe);
    const y = Math.sin(node.angle) * (node.baseDistance + breathe);

    node.x = state.cx + x + pointerX * react * 18 * depth;
    node.y = state.cy + y + pointerY * react * 18 * depth;
  }
}

function drawCore(time) {
  const context = ctx.core;
  const radius = Math.min(state.width, state.height) * (state.width < 760 ? 0.2 : 0.18);
  const pulse = 0.5 + Math.sin(time * (TWO_PI / 3)) * 0.5;

  context.clearRect(0, 0, state.width, state.height);
  updateNodes(time, radius);
  context.save();
  context.globalCompositeOperation = "lighter";

  drawEnergyHalo(context, radius, pulse, time);
  drawLinks(context, time, pulse);
  drawCoreParticles(context, radius, time);
  drawNodes(context, time, pulse);
  drawExpandingWave(context, radius, pulse);

  context.restore();
}

function drawEnergyHalo(context, radius, pulse, time) {
  const halo = context.createRadialGradient(
    state.cx, state.cy, radius * 0.08,
    state.cx, state.cy, radius * (1.18 + pulse * 0.05)
  );
  halo.addColorStop(0, `rgba(255, 255, 255, ${0.08 + pulse * 0.04})`);
  halo.addColorStop(0.22, `rgba(0, 229, 255, ${0.09 + pulse * 0.05})`);
  halo.addColorStop(0.52, `rgba(122, 92, 255, ${0.045 + pulse * 0.04})`);
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = halo;
  context.beginPath();
  context.arc(state.cx, state.cy, radius * 1.2, 0, TWO_PI);
  context.fill();

  for (let i = 0; i < 4; i += 1) {
    context.beginPath();
    context.ellipse(
      state.cx, state.cy,
      radius * (0.34 + i * 0.18 + pulse * 0.01),
      radius * (0.12 + i * 0.035),
      time * (0.22 + i * 0.08),
      0, TWO_PI
    );
    context.strokeStyle = `rgba(${i % 2 ? "122, 92, 255" : "0, 229, 255"}, ${0.07 + i * 0.018})`;
    context.lineWidth = 1.1;
    context.stroke();
  }
}

function drawLinks(context, time, pulse) {
  context.lineWidth = 0.72;

  for (const link of state.links) {
    const a = state.nodes[link.a];
    const b = state.nodes[link.b];
    const living = 0.45 + Math.sin(time * 2.4 + link.phase) * 0.35;
    const alpha = clamp((1 - link.dist / 150) * 0.16 + living * 0.12 + pulse * 0.03, 0.025, 0.34);

    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.strokeStyle = `rgba(0, 229, 255, ${alpha})`;
    context.stroke();

    const travel = (time * link.speed + link.phase) % 1;
    const px = a.x + (b.x - a.x) * travel;
    const py = a.y + (b.y - a.y) * travel;
    context.beginPath();
    context.fillStyle = `rgba(255, 255, 255, ${alpha * 2.2})`;
    context.arc(px, py, 1.15, 0, TWO_PI);
    context.fill();
  }
}

function drawNodes(context, time, pulse) {
  for (const node of state.nodes) {
    const blink = 0.45 + Math.sin(time * node.blink * 2.6 + node.pulse) * 0.45;
    const alpha = clamp(0.22 + blink * 0.62 + pulse * 0.09, 0.15, 1);
    const color = node.colorMix > 0.82 ? "122, 92, 255" : node.colorMix > 0.58 ? "58, 190, 255" : "0, 229, 255";

    context.beginPath();
    context.fillStyle = `rgba(${color}, ${alpha})`;
    context.arc(node.x, node.y, node.size * (0.82 + blink * 0.4), 0, TWO_PI);
    context.fill();

    if (blink > 0.78) {
      context.beginPath();
      context.fillStyle = `rgba(${color}, ${alpha * 0.12})`;
      context.arc(node.x, node.y, node.size * 5.6, 0, TWO_PI);
      context.fill();
    }
  }
}

function drawCoreParticles(context, radius, time) {
  for (const particle of state.particles) {
    particle.angle += particle.speed;
    const drift = Math.sin(time * particle.drift + particle.phase) * 18;
    const x = state.cx + Math.cos(particle.angle) * (particle.radius + drift);
    const y = state.cy + Math.sin(particle.angle) * (particle.radius * 0.84 + drift);
    const alpha = 0.18 + Math.sin(time * 1.5 + particle.phase) * 0.12;

    context.beginPath();
    context.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    context.arc(x, y, particle.size, 0, TWO_PI);
    context.fill();
  }
}

function drawExpandingWave(context, radius, pulse) {
  const waveRadius = radius * (0.22 + pulse * 0.92);
  context.beginPath();
  context.arc(state.cx, state.cy, waveRadius, 0, TWO_PI);
  context.strokeStyle = `rgba(0, 229, 255, ${(1 - pulse) * 0.22})`;
  context.lineWidth = 1.5;
  context.stroke();
}

// ─── Animation Loop ───

function animate(now) {
  state.time = now * 0.001;
  state.pointer.x += (state.pointer.tx - state.pointer.x) * 0.075;
  state.pointer.y += (state.pointer.ty - state.pointer.y) * 0.075;

  drawStars(state.time);
  drawCircuitry(state.time);
  drawCore(state.time);

  requestAnimationFrame(animate);
}

// ─── GSAP Enhancements ───

function initGsap() {
  if (!window.gsap) return;

  gsap.to(coreShell, {
    filter: "saturate(1.22) brightness(1.16)",
    duration: 1.5,
    repeat: -1,
    yoyo: true,
    ease: "sine.inOut",
  });

  gsap.to(".hud-front", {
    opacity: 0.76,
    duration: 1.5,
    repeat: -1,
    yoyo: true,
    ease: "sine.inOut",
  });
}

// ─── Event Bindings ───

function bindEvents() {
  window.addEventListener("resize", measure, { passive: true });
  window.addEventListener("pointermove", updatePointer, { passive: true });
  window.addEventListener(
    "pointerleave",
    () => {
      state.pointer.tx = 0.5;
      state.pointer.ty = 0.5;
      state.pointer.active = false;
    },
    { passive: true }
  );

  window.addEventListener(
    "pointermove",
    () => {
      const x = state.pointer.tx * state.width;
      const y = state.pointer.ty * state.height;
      cursorAura.style.transform = `translate3d(${x}px, ${y}px, 0) translate3d(-50%, -50%, 0)`;

      const tiltX = (state.pointer.y - 0.5) * -10;
      const tiltY = (state.pointer.x - 0.5) * 10;
      const moveX = (state.pointer.x - 0.5) * 18;
      const moveY = (state.pointer.y - 0.5) * 18;
      coreShell.style.transform = `translate3d(${moveX}px, ${moveY}px, 0) rotateX(${tiltX}deg) rotateY(${tiltY}deg)`;
    },
    { passive: true }
  );
}

// ─── AI State Sync ───

State.subscribe("aiState", (aiState) => {
  // Sync to DOM for CSS selectors
  document.querySelector(".jarvis-os").dataset.aiState = aiState;
});

// ─── Boot Sequence ───

async function boot() {
  console.log("%c[JARVIS] Booting AI Operating System...", "color:#00e5ff;font-weight:bold;font-size:14px");

  // Canvas engine
  measure();
  bindEvents();
  initGsap();
  requestAnimationFrame(animate);

  // Initialize Memory Engine (IndexedDB)
  try {
    await Memory.initDB();
    console.log("%c[JARVIS] Memory engine initialized.", "color:#00ff88");

    // Load persisted memories into state
    const memories = await Memory.getAllMemories();
    State.set("memories", memories);

    const conversations = await Memory.getRecentConversations(10);
    State.set("conversations", conversations);
  } catch (err) {
    console.warn("[JARVIS] Memory engine failed:", err.message);
  }

  // Initialize modules
  Notifications.init();
  Dashboard.init();
  Voice.init();
  Focus.init();
  Navigation.init();
  Settings.init();
  HUD.init();

  // Initialize Execution Server connection (Phase 3)
  try {
    const serverOnline = await Server.init();
    if (serverOnline) {
      console.log("%c[JARVIS] Execution server connected — full system control available.", "color:#00ff88");
    } else {
      console.log("%c[JARVIS] Execution server offline — running in browser-only mode.", "color:#ff9800");
    }
  } catch (err) {
    console.warn("[JARVIS] Server connection error:", err.message);
  }

  // Check for onboarding (first launch)
  try {
    const wasOnboarded = await Onboarding.checkAndRun();
    if (!wasOnboarded) {
      // Returning user — welcome back
      setTimeout(() => {
        const userName = State.get("userName");
        Notifications.success(
          "JARVIS Online",
          userName
            ? `Welcome back, ${userName}. All systems operational.`
            : "All systems operational. Ready for input."
        );
      }, 1500);
    }
  } catch (err) {
    console.warn("[JARVIS] Onboarding error:", err);
    setTimeout(() => {
      Notifications.success("JARVIS Online", "All systems operational. Ready for input.");
    }, 1500);
  }

  console.log("%c[JARVIS] Boot complete.", "color:#00ff88;font-weight:bold");
}

boot();
