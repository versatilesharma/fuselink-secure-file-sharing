// Shared by every page: API calls, formatting, saved files and the fuse.

import { isXray, noteReply } from "./xray.js";

export const $ = (id) => document.getElementById(id);
// The folder this site is served from, wherever it is hosted.
export const ROOT = new URL("./", import.meta.url).href;

// In the Streamlit version the site sits in a frame inside Streamlit's page.
// Links must then point to the outer page, which people can open directly.
export const outer = (() => {
  try { return top !== self && top.location.origin === location.origin ? top.location : null; } catch { return null; }
})();
export const shareLink = (id, key) => (outer
  ? `${outer.origin}${outer.pathname}?f=${id}#${key}`
  : `${ROOT}f/${id}#${key}`);
export const keyFromLink = () => (location.hash || outer?.hash || "").slice(1);

const calm = matchMedia("(prefers-reduced-motion: reduce)");

// ---------------------------------------------------------------- API

export async function api(path, { method = "GET", body, token, reason, quiet = false } = {}) {
  // Some hosts, such as Streamlit Community Cloud, reject a POST with no body.
  if (method === "POST") body ??= {};
  let response;
  try {
    response = await fetch(`${ROOT}api${path}`, {
      method,
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { "X-Owner-Token": token }),
        ...(reason && { "X-Reason": reason }),
        ...(isXray() && { "X-Xray": "1" }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }
  noteReply(response, quiet);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || `The server answered with error ${response.status}. Try again in a moment.`);
    error.code = data.error;
    error.status = response.status;
    throw error;
  }
  return data;
}

// --------------------------------------------------------- formatting

export function formatSize(bytes) {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) { bytes /= 1024; i++; }
  return `${i && bytes < 10 ? bytes.toFixed(1) : Math.round(bytes)} ${units[i]}`;
}

export function formatTime(seconds) {
  seconds = Math.max(0, Math.ceil(seconds));
  const d = Math.floor(seconds / 86400);
  const h = Math.floor(seconds / 3600) % 24;
  const m = Math.floor(seconds / 60) % 60;
  const s = seconds % 60;
  if (d) return `${d}d ${h}h ${m}m`;
  if (h) return `${h}h ${m}m ${s}s`;
  return m ? `${m}m ${s}s` : `${s}s`;
}

export const formatDate = (seconds) => new Date(seconds * 1000)
  .toLocaleString("en-IN", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

export async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
  } catch {
    button.textContent = "Press Ctrl+C";
  }
  setTimeout(() => { button.textContent = "Copy link"; }, 1800);
}

// ------------------------------------------- files sent by this browser

const KEY = "fuselink-files";
export function loadFiles() {
  try { return (JSON.parse(localStorage.getItem(KEY)) || []).filter((file) => file.key); } catch { return []; }
}
export function saveFiles(files) {
  try { localStorage.setItem(KEY, JSON.stringify(files)); } catch { /* storage is off */ }
}

// --------------------------------------------------------------- fuse
// A rope drawn in SVG. set(0..1) changes its length. When lit, sparks fly
// from the burning end on a small canvas.

let fuseCount = 0;
export class Fuse {
  constructor(element, { lit = false, height = 64 } = {}) {
    this.element = element;
    this.height = height;
    this.lit = lit;
    this.value = 1;
    this.sparks = [];
    this.wind = 0; // 0 is still air, 1 is a strong breath
    const clip = `fuse-${++fuseCount}`;
    element.insertAdjacentHTML("afterbegin", `
      <svg aria-hidden="true" height="${height}">
        <defs><clipPath id="${clip}"><rect y="-20" height="${height + 40}"/></clipPath></defs>
        <path class="ash"/>
        <g clip-path="url(#${clip})"><path class="rope"/><path class="twist"/></g>
        <circle class="tip" r="10"/>
      </svg><canvas aria-hidden="true"></canvas><i class="glow" aria-hidden="true"></i>`);
    this.svg = element.querySelector("svg");
    this.canvas = element.querySelector("canvas");
    this.glow = element.querySelector(".glow");
    this.rect = this.svg.querySelector("rect");
    this.tip = this.svg.querySelector("circle");
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(element);
    this.resize();
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  yAt(x) {
    // A gentle wave that is tied flat at the left end.
    const ease = Math.min(1, x / 140);
    const swing = this.height * 0.2 * ease * ease * (3 - 2 * ease);
    return this.height / 2 + Math.sin(x / 46) * swing;
  }

  resize() {
    this.width = this.element.clientWidth;
    let path = "";
    for (let x = 0; x <= this.width - 14; x += 4) {
      path += `${x ? "L" : "M"}${x} ${this.yAt(x).toFixed(1)}`;
    }
    this.svg.setAttribute("width", this.width);
    this.svg.querySelectorAll("path").forEach((p) => p.setAttribute("d", path || "M0 0"));
    const scale = devicePixelRatio || 1;
    this.canvas.width = this.width * scale;
    this.canvas.height = (this.height + 80) * scale;
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height + 80}px`;
    this.pen = this.canvas.getContext("2d");
    this.pen.scale(scale, scale);
    this.set(this.value);
  }

  set(value) {
    this.value = Math.min(1, Math.max(0, value));
    this.x = 14 + this.value * Math.max(0, this.width - 28);
    this.y = this.yAt(this.x);
    this.rect.setAttribute("width", this.x);
    this.tip.setAttribute("cx", this.x);
    this.tip.setAttribute("cy", this.y);
    this.glow.style.translate = `${this.x}px ${this.y}px`;
    this.element.classList.toggle("lit", this.lit);
  }

  animate() {
    if (!this.element.isConnected) { this.observer.disconnect(); return; }
    requestAnimationFrame(this.animate);
    if (!this.pen) return;
    const pen = this.pen;
    pen.clearRect(0, 0, this.width, this.height + 80);
    if (!this.lit || calm.matches) { this.sparks.length = 0; return; }

    const x = this.x;
    const y = this.y + 40; // the canvas starts 40px above the rope
    for (let i = 0; i < 2; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.6 + Math.random() * 2.6;
      this.sparks.push({ x, y, dx: Math.cos(angle) * speed + 0.5 + this.wind * 9, dy: Math.sin(angle) * speed - 0.7, life: 1 });
    }
    pen.lineCap = "round";
    for (const s of this.sparks) {
      pen.strokeStyle = s.life > 0.6 ? "#fff8e3" : "#e3175f";
      pen.globalAlpha = Math.max(0, s.life);
      pen.lineWidth = 3.2 * s.life + 0.4;
      pen.beginPath();
      pen.moveTo(s.x, s.y);
      s.x += s.dx; s.y += s.dy; s.dy += 0.07; s.life -= 0.032;
      pen.lineTo(s.x + s.dx * 2, s.y + s.dy * 2);
      pen.stroke();
    }
    pen.globalAlpha = 1;
    // The glowing star at the burning end.
    const size = (15 + Math.random() * 6) * (1 - this.wind * 0.6);
    pen.save();
    pen.translate(x, y);
    pen.rotate(Math.random() * 0.5);
    for (const [colour, radius] of [["#e3175f", size], ["#fff8e3", size * 0.55]]) {
      pen.fillStyle = colour;
      pen.beginPath();
      for (let i = 0; i < 16; i++) {
        const r = i % 2 ? radius * 0.5 : radius;
        pen.lineTo(Math.cos((i * Math.PI) / 8) * r, Math.sin((i * Math.PI) / 8) * r);
      }
      pen.fill();
    }
    pen.restore();
    this.sparks = this.sparks.filter((s) => s.life > 0);
  }
}
