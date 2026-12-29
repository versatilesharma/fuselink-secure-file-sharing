// Festive strings that hang down both edges on wide screens. They swing when
// the page scrolls or the mouse passes, and the lamp at the end of each one
// is lit for as long as a fuse is burning on the page.

import { DESIGNS } from "./designs.js";
import { front } from "./effects.js";
import { play } from "./sound.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const INK = "#1d1552";
const COLOURS = ["#ffc629", "#e3175f", "#ff8a3d"];

const beads = (count) => {
  const height = count * 17 + 6;
  const dots = Array.from({ length: count }, (_, i) => `<circle cx="23" cy="${i * 17 + 12}" r="${i % 3 === 1 ? 9 : 7}" fill="${COLOURS[i % 3]}" stroke="${INK}" stroke-width="3"/>`).join("");
  return `<svg class="beads" width="46" height="${height}" viewBox="0 0 46 ${height}"><path d="M23 0V${height}" stroke="${INK}" stroke-width="4"/><path d="M23 0V${height}" stroke="#fff8e3" stroke-width="1.5"/>${dots}</svg>`;
};
const charm = (id) => `<div class="charm" data-design="${id}" title="${DESIGNS[id].name}">${DESIGNS[id].art}</div>`;
const LAMP = `<svg class="lamp" width="56" height="70" viewBox="0 0 56 70">
  <path d="M28 0V10M8 44 28 10 48 44" fill="none" stroke="${INK}" stroke-width="3"/>
  <path class="lamp-flame" d="M29 18c8 8 10 15 5 21-6 5-14 1-13-7 1-6 7-7 8-14Z" fill="#ffc629" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M4 42c15 4 33 4 48 0-2 13-11 20-24 20S6 55 4 42Z" fill="#e3175f" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/>
  <path d="M17 52h.1M28 54h.1M39 52h.1" stroke="#fff8e3" stroke-width="5" stroke-linecap="round"/></svg>`;

// Each part hangs inside the one above it, so the string bends as it swings.
function hang(side, parts) {
  const string = document.createElement("div");
  string.className = `side ${side}`;
  string.setAttribute("aria-hidden", "true"); // decoration: the real choices are in the form
  let parent = string;
  const links = parts.map((html) => {
    const link = document.createElement("div");
    link.className = "link";
    link.innerHTML = html;
    parent.append(link);
    parent = link;
    return link;
  });
  document.body.append(string);
  return { string, links, angle: 0, speed: 0 };
}

const strings = [
  hang("left", [beads(6), charm("classic"), beads(4), charm("rocket"), beads(3), LAMP]),
  hang("right", [beads(4), charm("peacock"), beads(5), charm("festival"), beads(2), LAMP]),
];

// ------------------------------------------------------------ swinging

let moving = false;
function swing() {
  moving = false;
  for (const s of strings) {
    s.speed = (s.speed - s.angle * 0.012) * 0.975;
    s.angle = Math.max(-2.8, Math.min(2.8, s.angle + s.speed));
    s.links.forEach((link, i) => { link.style.rotate = `${(s.angle * (i ? 0.45 : 0.6)).toFixed(2)}deg`; });
    if (Math.abs(s.speed) > 0.004 || Math.abs(s.angle) > 0.02) moving = true;
  }
  if (moving) requestAnimationFrame(swing);
}
function push(string, amount) {
  if (calm.matches) return;
  string.speed += amount;
  if (!moving) { moving = true; requestAnimationFrame(swing); }
}

let last = scrollY;
addEventListener("scroll", () => {
  const amount = Math.max(-0.5, Math.min(0.5, (scrollY - last) * 0.006));
  last = scrollY;
  push(strings[0], amount);
  push(strings[1], -amount);
}, { passive: true });

for (const s of strings) {
  s.string.addEventListener("pointerover", (event) => push(s, Math.sign(event.movementX || 1) * 0.45));
  s.string.addEventListener("click", (event) => {
    push(s, 0.8);
    const spot = event.target.closest(".charm, .lamp, .beads").getBoundingClientRect();
    front.sparks(spot.left + spot.width / 2, spot.top + spot.height / 2, 26, 6);
    play("scratch");
    // On the home page, a hanging matchbox also chooses that design.
    const design = event.target.closest(".charm")?.dataset.design;
    const choice = design && document.querySelector(`#design-row input[value=${design}]`);
    if (choice && !choice.closest("fieldset").disabled) {
      choice.checked = true;
      choice.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
}
push(strings[0], 0.5);
push(strings[1], -0.4);

setInterval(() => {
  const lit = Boolean(document.querySelector(".fuse.lit"));
  for (const { string } of strings) string.classList.toggle("lit", lit);
}, 400);
