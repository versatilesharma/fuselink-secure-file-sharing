// Every sound is made in the browser from filtered noise. No audio files.

let audio;
let noise;
let output;
let crackling = false;
const isOn = () => document.documentElement.dataset.sound === "on";

function start() {
  if (!isOn()) return false;
  if (!audio) {
    audio = new AudioContext();
    // Everything goes through a limiter, so mixed sounds never distort.
    output = audio.createDynamicsCompressor();
    output.connect(audio.destination);
    noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (audio.state === "suspended") audio.resume();
  return audio.state === "running";
}

function hiss({ from, to, length, volume, type = "bandpass", delay = 0 }) {
  const at = audio.currentTime + delay;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = noise;
  filter.type = type;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + Math.min(0.02, length / 4));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(gain).connect(output);
  source.start(at, Math.random() * 0.4);
  source.stop(at + length);
}

// A flame that catches, burns and settles: a low roar that flickers, a
// breathy hiss above it, and wood crackling on top.
function flame(length) {
  const at = audio.currentTime + 0.1;
  for (const [type, frequency, volume] of [["lowpass", 260, 0.95], ["bandpass", 900, 0.2]]) {
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const flicker = audio.createGain();
    const fade = audio.createGain();
    source.buffer = noise;
    source.loop = true;
    filter.type = type;
    filter.frequency.setValueAtTime(frequency * 2.5, at);
    filter.frequency.exponentialRampToValueAtTime(frequency, at + 0.7);
    flicker.gain.setValueAtTime(1, at);
    for (let t = 0.12; t < length; t += 0.07 + Math.random() * 0.1) {
      flicker.gain.linearRampToValueAtTime(0.55 + Math.random() * 0.45, at + t);
    }
    fade.gain.setValueAtTime(0.0001, at);
    fade.gain.exponentialRampToValueAtTime(volume, at + 0.25);
    fade.gain.setValueAtTime(volume, at + length * 0.5);
    fade.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(flicker).connect(fade).connect(output);
    source.start(at, Math.random());
    source.stop(at + length);
  }
  for (let t = 0.3; t < length * 0.85; t += 0.04 + Math.random() ** 2 * 0.3) {
    hiss({ from: 2200 + Math.random() * 3500, to: 1200, length: 0.012 + Math.random() * 0.035, volume: 0.15 + Math.random() * 0.4, delay: t });
  }
}

const SOUNDS = {
  scratch() { hiss({ from: 3200 + Math.random() * 1200, to: 4200, length: 0.07, volume: 0.22 }); },
  strike() {
    hiss({ from: 2500, to: 6000, length: 0.16, volume: 0.5 });
    hiss({ from: 5000, to: 900, length: 0.55, volume: 0.35, delay: 0.14 });
    flame(4.5);
  },
  boom() {
    hiss({ from: 900, to: 60, length: 0.6, volume: 0.6, type: "lowpass" });
    for (let i = 0; i < 9; i++) hiss({ from: 5000, to: 3000, length: 0.04, volume: 0.15, delay: 0.25 + Math.random() * 0.6 });
  },
  // Two metal cans: a bright ring, a dull knock, then the drink fizzing.
  clink() {
    for (const [pitch, volume, length] of [[2350, 0.2, 0.5], [3710, 0.12, 0.38], [5240, 0.07, 0.25]]) {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.frequency.value = pitch;
      gain.gain.setValueAtTime(volume, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + length);
      tone.connect(gain).connect(output);
      tone.start();
      tone.stop(audio.currentTime + length);
    }
    hiss({ from: 900, to: 200, length: 0.09, volume: 0.6, type: "lowpass" });
    hiss({ from: 7500, to: 4500, length: 1.5, volume: 0.14, type: "highpass", delay: 0.06 });
  },
  puff() { hiss({ from: 1800, to: 300, length: 0.75, volume: 0.55 }); hiss({ from: 6000, to: 2500, length: 0.5, volume: 0.12, delay: 0.25 }); },
  pop() { hiss({ from: 1400, to: 90, length: 0.22, volume: 0.9, type: "lowpass" }); },
  burn() { hiss({ from: 700, to: 2600, length: 0.95, volume: 0.35 }); },
};

// The first sound also needs a click or key press: browsers insist on it.
export function play(name) {
  if (start() || audio?.state === "suspended") if (isOn()) SOUNDS[name]();
}

export function crackle(on) {
  if (on === crackling) return;
  crackling = on;
  const next = () => {
    if (!crackling) return;
    if (isOn() && !document.hidden && audio?.state === "running") {
      hiss({ from: 3000 + Math.random() * 3000, to: 1500, length: 0.015 + Math.random() * 0.03, volume: 0.05 + Math.random() * 0.12 });
    }
    setTimeout(next, 30 + Math.random() ** 2 * 260);
  };
  next();
}

addEventListener("fuselink-settings", start);
addEventListener("pointerdown", start);
addEventListener("pointerup", start); // phones allow sound only after a tap ends
addEventListener("keydown", start);
