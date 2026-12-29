// Listens for someone blowing into the microphone.
//
// The sound is only measured for loudness, on this device. It is never
// recorded, stored or sent anywhere.

const NEEDED = 0.7; // seconds of steady blowing
const LEARNING = 0.6; // seconds spent measuring how noisy the room is

export async function listenForBlow({ onChange, onBlown }) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("no microphone");
  // The usual voice filters remove exactly the sound that is needed here.
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const audio = new AudioContext();
  await audio.resume();
  const meter = audio.createAnalyser();
  meter.fftSize = 2048;
  audio.createMediaStreamSource(stream).connect(meter);
  const samples = new Float32Array(meter.fftSize);

  let stopped = false;
  let timer;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    stream.getTracks().forEach((track) => track.stop());
    audio.close();
  };

  const began = performance.now();
  let last = began;
  let room = 0;
  let strength = 0;
  // A timer, not animation frames, so a slow screen doesn't change the result.
  timer = setInterval(() => {
    const now = performance.now();
    const passed = Math.min(0.1, (now - last) / 1000);
    last = now;
    meter.getFloatTimeDomainData(samples);
    const loudness = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
    if (now - began < LEARNING * 1000) {
      room = Math.max(room, Math.min(loudness, 0.05));
      onChange(0, 0);
      return;
    }
    const limit = Math.max(0.07, room * 3);
    // Blowing is steady. Talking has gaps, and each gap undoes the progress.
    strength = loudness > limit ? strength + passed : Math.max(0, strength - passed * 3);
    onChange(Math.min(1, loudness / (limit * 2)), Math.min(1, strength / NEEDED));
    if (strength >= NEEDED) { stop(); onBlown(); }
  }, 40);
  return stop;
}
