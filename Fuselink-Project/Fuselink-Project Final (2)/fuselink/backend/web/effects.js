// Sparks, fireworks and burning paper, drawn on a canvas over the page.
// Nothing moves for people who ask their device for reduced motion.

import { play } from "./sound.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const FESTIVE = ["#e3175f", "#0a8f7f", "#fff8e3", "#5b2fc4", "#ff8a3d"];
const EMBERS = ["#fff8e3", "#ff8a3d", "#e3175f"];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

class Layer {
  constructor(z) {
    this.canvas = document.createElement("canvas");
    this.canvas.setAttribute("aria-hidden", "true");
    this.canvas.style.cssText = `position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:${z}`;
    this.pen = this.canvas.getContext("2d");
    this.bits = [];
    this.running = false;
    this.draw = this.draw.bind(this);
  }

  add(bit) {
    if (calm.matches || this.bits.length > 1500) return;
    this.bits.push({ life: 1, fade: 0.02, fall: 0.06, drag: 0.98, size: 3, ...bit });
    if (this.running) return;
    this.running = true;
    document.body.append(this.canvas);
    const scale = devicePixelRatio || 1;
    this.canvas.width = innerWidth * scale;
    this.canvas.height = innerHeight * scale;
    this.pen.setTransform(scale, 0, 0, scale, 0, 0);
    this.pen.lineCap = "round";
    requestAnimationFrame(this.draw);
  }

  sparks(x, y, count, power = 5, colours = EMBERS) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * power;
      this.add({ x, y, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed - 1, fade: 0.03, colour: pick(colours) });
    }
  }

  smoke(x, y) {
    for (let i = 0; i < 46; i++) {
      setTimeout(() => this.add({
        x: x + (Math.random() - 0.5) * 16, y, dx: 0.6 + Math.random() * 2.6, dy: -0.8 - Math.random() * 1.8,
        fall: -0.012, drag: 0.985, fade: 0.011, size: 14 + Math.random() * 16, colour: pick(["#6b6485", "#8d87a3", "#b3aec4"]),
      }), i * 22);
    }
  }

  // Foam thrown up by two cans, falling back down in drops.
  splash(x, y, count, colours) {
    for (let i = 0; i < count; i++) {
      this.add({
        x: x + (Math.random() - 0.5) * 60, y: y + Math.random() * 14,
        dx: (Math.random() - 0.5) * 15, dy: -5 - Math.random() * 11,
        fall: 0.42, drag: 0.985, fade: 0.013, size: 6 + Math.random() * 11, colour: pick(colours),
      });
    }
  }

  burst(x, y) {
    play("boom");
    const colours = [pick(FESTIVE), pick(FESTIVE)];
    for (let i = 0; i < 84; i++) {
      const angle = (i / 84) * Math.PI * 2;
      const speed = i % 2 ? 9 + Math.random() * 2 : 4 + Math.random() * 3;
      this.add({ x, y, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed, fade: 0.013, drag: 0.965, size: 5, colour: colours[i % 2] });
    }
  }

  draw() {
    const pen = this.pen;
    pen.clearRect(0, 0, innerWidth, innerHeight);
    for (const b of this.bits) {
      pen.globalAlpha = Math.max(0, Math.min(1, b.life * 1.6));
      pen.strokeStyle = b.colour;
      pen.lineWidth = b.size * (0.4 + 0.6 * b.life);
      pen.beginPath();
      pen.moveTo(b.x - b.dx * 1.8, b.y - b.dy * 1.8);
      pen.lineTo(b.x, b.y);
      pen.stroke();
      b.dx *= b.drag; b.dy = b.dy * b.drag + b.fall;
      b.x += b.dx; b.y += b.dy; b.life -= b.fade;
    }
    this.bits = this.bits.filter((b) => b.life > 0);
    if (this.bits.length) return requestAnimationFrame(this.draw);
    this.running = false;
    this.canvas.remove();
  }
}

export const front = new Layer(31); // above everything, the cheers included
export const back = new Layer(0); // behind the content, in front of the rays

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const middle = (element) => {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: Math.min(innerHeight * 0.7, Math.max(120, box.top + box.height / 2)), size: box.width };
};

// A spark climbs from the fuse, then fireworks open behind the target.
export async function fireworks(from, target) {
  if (calm.matches) return;
  const start = middle(from);
  const end = middle(target);
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = start.x + (end.x - start.x) * t;
    const y = start.y + (end.y - start.y) * (1 - (1 - t) ** 2);
    front.sparks(x, y, 7, 2.4, ["#e3175f", "#fff8e3", "#1d1552"]);
    await wait(16);
  }
  for (const [dx, dy] of [[0, 0], [-0.75, -0.35], [0.7, -0.45], [-0.6, 0.45], [0.65, 0.4]]) {
    back.burst(end.x + dx * end.size, end.y + dy * end.size);
    await wait(240);
  }
}

// Burn an element from its edges to the middle. A ragged clip-path eats the
// element away, while a canvas inside it paints the charred, glowing rim.
export function burnAway(element, duration = 2600) {
  if (calm.matches) return Promise.resolve();
  play("burn");
  return new Promise((resolve) => {
    const pad = 36; // room for the frame and shadow around the element
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.width = width + pad * 2;
    canvas.height = height + pad * 2;
    const inset = -pad - element.clientLeft;
    canvas.style.cssText = `position:absolute;left:${inset}px;top:${inset}px;width:${canvas.width}px;height:${canvas.height}px;max-width:none;pointer-events:none;z-index:9`;
    element.append(canvas);
    const pen = canvas.getContext("2d");
    pen.lineJoin = "round";

    // Points around the edge, each with its own burning speed.
    const W = canvas.width;
    const H = canvas.height;
    const rim = [];
    const step = 9;
    for (let x = 0; x < W; x += step) rim.push([x, 0]);
    for (let y = 0; y < H; y += step) rim.push([W, y]);
    for (let x = W; x > 0; x -= step) rim.push([x, H]);
    for (let y = H; y > 0; y -= step) rim.push([0, y]);
    const phase = Math.random() * 9;
    const rough = rim.map((_, i) => {
      const a = (i / rim.length) * Math.PI * 2;
      return 0.5 * Math.sin(a * 3 + phase) + 0.3 * Math.sin(a * 7 + phase * 2) + 0.2 * Math.sin(a * 17) + (Math.random() - 0.5) * 0.28;
    });

    const began = performance.now();
    const frame = (time) => {
      const t = Math.min(1, Math.max(0, (time - began) / duration));
      const spread = Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5) * 0.17;
      const points = rim.map(([x, y], i) => {
        const k = Math.min(1, Math.max(0, t * 1.18 - 0.02 + rough[i] * spread));
        return [x + (W / 2 - x) * k, y + (H / 2 - y) * k];
      });
      element.style.clipPath = `polygon(${points.map(([x, y]) => `${(x - pad).toFixed(1)}px ${(y - pad).toFixed(1)}px`).join(",")})`;
      element.style.transform = `perspective(900px) rotateX(${t * 16}deg) rotateZ(${t * -3}deg) scale(${1 - t * 0.08})`;

      pen.clearRect(0, 0, W, H);
      const path = new Path2D(`M${points.map((p) => p.join(" ")).join("L")}Z`);
      for (const [line, colour] of [[96, "rgba(70,30,10,.28)"], [66, "rgba(45,18,10,.55)"], [40, "rgba(20,8,12,.95)"], [15, "#e3175f"], [9, "#ff8a3d"], [4, "#fff3b0"]]) {
        pen.lineWidth = line;
        pen.strokeStyle = colour;
        pen.stroke(path);
      }

      const box = element.getBoundingClientRect();
      for (let i = 0; i < 5; i++) {
        const [x, y] = pick(points);
        const ash = Math.random() < 0.6;
        front.add({
          x: box.left + ((x - pad) / width) * box.width,
          y: box.top + ((y - pad) / height) * box.height,
          dx: (Math.random() - 0.5) * 2, dy: -1 - Math.random() * 2.5,
          fall: -0.025, fade: 0.012, size: ash ? 5 : 3, colour: ash ? "#3a3048" : pick(EMBERS),
        });
      }
      if (t < 1) return requestAnimationFrame(frame);
      canvas.remove();
      element.style.clipPath = element.style.transform = "";
      resolve();
    };
    requestAnimationFrame(frame);
  });
}
