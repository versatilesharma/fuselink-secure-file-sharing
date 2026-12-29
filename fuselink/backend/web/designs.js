// The four matchbox labels. Their colours are in style.css.

const INK = "#1d1552";
const line = `stroke="${INK}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;
const svg = (body) => `<svg viewBox="0 0 220 120">${body}</svg>`;

const feathers = [-72, -48, 48, 72, -24, 24, 0].map((angle) => `
  <g transform="rotate(${angle} 110 106)">
    <path d="M110 104C92 70 92 20 110 10c18 10 18 60 0 94Z" fill="#0a8f7f" ${line}/>
    <circle cx="110" cy="35" r="10" fill="#ffc629"/><circle cx="110" cy="35" r="5" fill="${INK}"/>
  </g>`).join("");

const garland = Array.from({ length: 11 }, (_, i) => {
  const x = 10 + i * 20;
  const y = 12 + 16 * Math.sin((i / 10) * Math.PI);
  return `<circle cx="${x}" cy="${y.toFixed(1)}" r="8" fill="${i % 2 ? "#e3175f" : "#ffc629"}" stroke="${INK}" stroke-width="4"/>`;
}).join("");

export const DESIGNS = {
  classic: {
    name: "Paper plane",
    art: svg(`<path d="M14 104C46 112 58 74 88 86" fill="none" ${line} stroke-dasharray="9 9"/>
      <path d="M88 84 206 12 158 112 128 88Z" fill="#fff8e3" ${line}/>
      <path d="M206 12 128 88 126 114 144 100" fill="#0a8f7f" ${line}/>
      <path d="M14 88c10 6 14 14 8 24-8 8-20 2-18-8 1-5 4-6 4-10 3 1 5 3 5 5 2-3 2-7 1-11Z" fill="#e3175f" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`),
  },
  peacock: {
    name: "Peacock",
    art: svg(`${feathers}
      <path d="M96 114c-6-20 2-32 6-42 2-6 0-12 0-14 0-12 18-12 18 0 0 8 2 12 5 18 6 14 6 26 1 38Z" fill="#0a5fb4" ${line}/>
      <path d="m120 56 13 5-12 5Z" fill="#ffc629" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
      <circle cx="112" cy="58" r="3" fill="#fff8e3"/>`),
  },
  rocket: {
    name: "Rocket",
    art: svg(`<g transform="rotate(52 110 60)">
      <path d="M97 92c-6 14 6 18 13 36 7-18 19-22 13-36Z" fill="#ffc629" ${line}/>
      <path d="M90 58 70 82v18l22-10M130 58l20 24v18l-22-10" fill="#e3175f" ${line}/>
      <path d="M110-10c26 24 28 66 16 102H94C82 56 84 14 110-10Z" fill="#fff8e3" ${line}/>
      <circle cx="110" cy="40" r="11" fill="#0a8f7f" ${line}/></g>
      <path d="m36 18 4 10 10 4-10 4-4 10-4-10-10-4 10-4ZM190 84l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" fill="#fff8e3" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`),
  },
  festival: {
    name: "Festival lamp",
    art: svg(`${garland}
      <path d="M112 34c14 14 18 30 6 42-10 8-24 2-24-12 0-12 14-14 18-30Z" fill="#ffc629" ${line}/>
      <path d="M50 78c34 8 86 8 120 0-6 24-26 36-60 36S56 102 50 78Z" fill="#e3175f" ${line}/>
      <path d="M78 96h.1M100 101h.1M121 101h.1M143 96h.1" stroke="#fff8e3" stroke-width="8" stroke-linecap="round"/>`),
  },
};

export const REACTIONS = {
  fire: ["🔥", "Fire"], love: ["❤️", "Love it"], clap: ["👏", "Well done"],
  wow: ["😮", "Wow"], laugh: ["😂", "Funny"], thanks: ["🙏", "Thank you"],
};

// The stamp on a destruction certificate: a burnt match on a rosette.
export const SEAL = `<svg viewBox="0 0 200 200">
  <polygon points="180.0,100.0 190.9,114.4 176.1,124.7 182.0,141.8 164.7,147.0 165.1,165.1 147.0,164.7 141.8,182.0 124.7,176.1 114.4,190.9 100.0,180.0 85.6,190.9 75.3,176.1 58.2,182.0 53.0,164.7 34.9,165.1 35.3,147.0 18.0,141.8 23.9,124.7 9.1,114.4 20.0,100.0 9.1,85.6 23.9,75.3 18.0,58.2 35.3,53.0 34.9,34.9 53.0,35.3 58.2,18.0 75.3,23.9 85.6,9.1 100.0,20.0 114.4,9.1 124.7,23.9 141.8,18.0 147.0,35.3 165.1,34.9 164.7,53.0 182.0,58.2 176.1,75.3 190.9,85.6" fill="#e3175f" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
  <circle cx="100" cy="100" r="63" fill="#ffc629" stroke="${INK}" stroke-width="5"/>
  <circle cx="100" cy="100" r="54" fill="none" stroke="${INK}" stroke-width="2.5" stroke-dasharray="2 6" stroke-linecap="round"/>
  <path d="M84 78C74 70 94 64 84 54" fill="none" ${line}/>
  <path d="M86 90 128 132" stroke="${INK}" stroke-width="17" stroke-linecap="round"/>
  <path d="M100 104 127 131" stroke="#fff8e3" stroke-width="8" stroke-linecap="round"/>
  <circle cx="84" cy="88" r="13" fill="${INK}"/></svg>`;

// A small matchbox tied with string and closed with wax: a time capsule.
export const WAX_BOX = (id) => `<div class="tied" data-design="${id}">${DESIGNS[id].art}
  <svg class="ties" viewBox="0 0 220 130" preserveAspectRatio="none"><path d="M110-12V142M-12 65H232" stroke="${INK}" stroke-width="11"/><path d="M110-12V142M-12 65H232" stroke="#fff8e3" stroke-width="5" stroke-dasharray="7 5"/></svg>
  <svg class="wax" viewBox="0 0 100 100"><path d="M50 5c13-4 17 8 28 11s18 9 15 21 6 17-1 27-14 12-19 21-19 6-28 9-16-8-26-11S7 71 9 60 0 46 7 36s8-17 18-19S39 8 50 5Z" fill="#b30d46" ${line}/>
  <circle cx="50" cy="50" r="28" fill="none" stroke="${INK}" stroke-width="3" opacity=".6"/>
  <path d="M50 32v18l12 9" fill="none" stroke="#fff8e3" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`;
