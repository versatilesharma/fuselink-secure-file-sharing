// Two cans of Fizz, Fuselink's own made-up drink, clink in the middle of the
// page once a file is safely uploaded. A click or any key skips it.

import { front } from "./effects.js";
import { play } from "./sound.js";

const INK = "#1d1552";
const FOAM = ["#fff8e3", "#ffffff", "#ffe9a8"];
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const can = (side, body, band, text) => `
  <svg class="can ${side}" viewBox="0 0 150 270">
    <path d="M27 30 14 52V226L29 252H121L136 226V52L123 30Z" fill="${body}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
    <path d="M17 92C50 78 96 112 133 96V188C96 204 50 170 17 184Z" fill="${band}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M29 58V218" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".45"/>
    <text x="75" y="156" text-anchor="middle" transform="rotate(-7 75 146)" font-family="Shrikhand, Georgia, serif" font-size="46" fill="${text}" stroke="${INK}" stroke-width="7" paint-order="stroke" stroke-linejoin="round">Fizz</text>
    <path d="M78 199c9 8 12 16 6 23-7 6-17 1-15-8 1-5 5-6 5-10 2 1 3 2 4 4 1-3 1-6 0-9Z" fill="#ffc629" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <ellipse cx="75" cy="29" rx="49" ry="13" fill="#dfe3ef" stroke="${INK}" stroke-width="6"/>
    <ellipse cx="75" cy="28" rx="25" ry="5.5" fill="${INK}"/>
    <path class="foam" d="M44 28c-9-9 1-21 11-16 3-11 19-12 23-2 9-7 22 1 18 11 9 1 9 12 0 13-12 6-40 6-52-6Z" fill="#fff8e3" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
  </svg>`;

export async function cheers() {
  if (calm.matches) return;
  const stage = document.createElement("div");
  stage.className = "cheers";
  stage.setAttribute("aria-hidden", "true");
  stage.innerHTML = `<div class="cans">
    ${can("left", "#e3175f", "#ffc629", "#fff8e3")}${can("right", "#0a8f7f", "#ff9fc2", "#fff8e3")}
    <b>Cheers!</b></div>`;
  document.body.append(stage);
  const [left, right] = stage.querySelectorAll(".can");
  const word = stage.querySelector("b");

  let skip;
  const skipped = new Promise((resolve) => { skip = resolve; });
  stage.addEventListener("click", skip);
  addEventListener("keydown", skip);

  const pose = (x, y, turn) => `translate(${x}%, ${y}%) rotate(${turn}deg)`;
  const swing = (element, side) => element.animate([
    { transform: pose(side * 330, 40, side * 34), easing: "cubic-bezier(.2,.8,.3,1)" },
    { transform: pose(side * 62, 4, side * 16), offset: 0.2, easing: "cubic-bezier(.5,0,.9,.5)" },
    { transform: pose(side * 2, 0, side * -9), offset: 0.31, easing: "cubic-bezier(.1,.7,.3,1)" }, // clink
    { transform: pose(side * 24, 5, side * 7), offset: 0.42, easing: "ease-in-out" },
    { transform: pose(side * 17, 0, side * 3), offset: 0.56, easing: "ease-in-out" },
    { transform: pose(side * 19, 2, side * 5), offset: 0.8, easing: "cubic-bezier(.6,0,.9,.4)" },
    { transform: pose(side * 330, 50, side * 40) },
  ], { duration: 3000, fill: "both" });

  const clink = async () => {
    await wait(930);
    if (!stage.isConnected) return;
    play("clink");
    stage.classList.add("spilled");
    const box = stage.querySelector(".cans").getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height * 0.12;
    front.splash(x, y, 90, FOAM);
    front.sparks(x, y + 20, 34, 9);
    word.animate([
      { transform: "translate(-50%, 0) scale(.2) rotate(-14deg)", opacity: 0 },
      { transform: "translate(-50%, 0) scale(1.18) rotate(-5deg)", opacity: 1, offset: 0.16 },
      { transform: "translate(-50%, 0) scale(1) rotate(-5deg)", opacity: 1, offset: 0.85 },
      { transform: "translate(-50%, 0) scale(.8) rotate(-5deg)", opacity: 0 },
    ], { duration: 1750, fill: "both" });
  };

  swing(left, -1);
  swing(right, 1);
  clink();
  await Promise.race([wait(3000), skipped]);
  removeEventListener("keydown", skip);
  stage.remove();
}
