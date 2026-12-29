import { $, api, copyText, formatDate, formatSize, formatTime, Fuse, loadFiles, ROOT, saveFiles, shareLink } from "./common.js";
import { fingerprint, lock, lockText, newKey } from "./crypto.js";
import { listenForBlow } from "./blow.js";
import { DESIGNS, SEAL } from "./designs.js";
import { burnAway, fireworks, front } from "./effects.js";
import { crackle, play } from "./sound.js";
import { note as xrayNote } from "./xray.js";
import { certificateLink, getCertificate } from "./certificates.js";
import { drawQr } from "./qr.js";

const MAX_MB = Number(document.body.dataset.maxMb);
const MAX_SIZE = MAX_MB * 1024 * 1024;
const TIMES = [
  [60, "1 minute"], [600, "10 minutes"], [1800, "30 minutes"], [3600, "1 hour"],
  [21600, "6 hours"], [86400, "1 day"], [259200, "3 days"], [604800, "7 days"],
];

const sender = $("sender");
const box = $("box");
const fuse = new Fuse($("fuse"), { height: 72 });
let file = null;
let busy = false;

// ------------------------------------------------------- fuse length

function showTime() {
  const slider = $("time");
  const label = TIMES[slider.value][1];
  $("time-text").textContent = label;
  slider.setAttribute("aria-valuetext", label);
  // Even the shortest choice shows a little rope.
  fuse.set(0.08 + 0.92 * (slider.value / slider.max));
}
$("time").addEventListener("input", showTime);

// -------------------------------------------------------- box design

for (const [id, { name, art }] of Object.entries(DESIGNS)) {
  $("design-row").insertAdjacentHTML("beforeend", `
    <label class="mini" data-design="${id}" title="${name}">
      <input type="radio" name="design" value="${id}" class="visually-hidden" aria-label="${name}">${art}
    </label>`);
}
function showDesign() {
  const id = sender.elements.design.value;
  sender.dataset.design = id;
  $("emblem").innerHTML = DESIGNS[id].art;
}
$("design-row").addEventListener("change", showDesign);

// ------------------------------------------------------ time capsule

const MONTH = 30 * 86400;
const forPicker = (date) => new Date(date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

$("capsule").addEventListener("change", () => {
  const custom = $("capsule").value === "date";
  $("opens").hidden = !custom;
  if (!custom) return;
  $("opens").min = forPicker(new Date());
  $("opens").max = forPicker(new Date(Date.now() + MONTH * 1000));
  $("opens").value ||= forPicker(new Date(Date.now() + 86400000));
  $("opens").focus();
});

// Seconds until the box may be opened. 0 means right away.
function opensIn() {
  const choice = $("capsule").value;
  if (choice !== "morning" && choice !== "date") return Number(choice);
  const target = choice === "date" ? new Date($("opens").value) : new Date();
  if (choice === "morning") { target.setDate(target.getDate() + 1); target.setHours(9, 0, 0, 0); }
  const seconds = Math.round((target - Date.now()) / 1000);
  if (!(seconds >= 30 && seconds <= MONTH)) throw new Error("Choose an opening time in the next 30 days.");
  return seconds;
}

// -------------------------------------------------- striking the match

const match = $("match");
const STRIKE_LENGTH = 130; // pixels to rub before the match catches fire
let drag = null;

function putMatchBack() {
  drag = null;
  match.classList.remove("held", "burning");
  match.style.translate = "";
}

match.addEventListener("pointerdown", (event) => {
  if (busy || match.classList.contains("burning")) return;
  event.preventDefault();
  match.setPointerCapture(event.pointerId);
  drag = { x: event.clientX, y: event.clientY, rubbed: 0, last: null, scratched: 0 };
  match.classList.add("held");
});

match.addEventListener("pointermove", (event) => {
  if (!drag) return;
  match.style.translate = `${event.clientX - drag.x}px ${event.clientY - drag.y}px`;
  const tip = match.querySelector(".head").getBoundingClientRect();
  const strip = box.querySelector(".striker").getBoundingClientRect();
  const x = tip.left + tip.width / 2;
  const y = tip.top + tip.height / 2;
  const touching = x > strip.left - 10 && x < strip.right + 10 && y > strip.top - 18 && y < strip.bottom + 18;
  if (!touching) { drag.last = null; return; }
  if (drag.last !== null) {
    drag.rubbed += Math.abs(x - drag.last);
    front.sparks(x, y, 3, 4);
    if (performance.now() - drag.scratched > 60) { play("scratch"); drag.scratched = performance.now(); }
  }
  drag.last = x;
  if (drag.rubbed < STRIKE_LENGTH) return;
  if (!file) { putMatchBack(); say("The match is ready. Choose a file first.", true); return; }
  drag = null;
  match.classList.add("burning");
  front.sparks(x, y, 50, 8);
  play("strike"); // at once, not after the upload starts
  setTimeout(() => sender.requestSubmit(), 450);
});

for (const type of ["pointerup", "pointercancel"]) {
  match.addEventListener(type, () => { if (drag) putMatchBack(); });
}

// ----------------------------------------------------- choosing a file

function say(text, isError = false) {
  $("message").textContent = text;
  $("message").classList.toggle("error", isError);
}

function chooseFile(chosen) {
  if (!chosen || busy || sender.dataset.step === "done") return;
  if (chosen.size > MAX_SIZE) return say(`That file is ${formatSize(chosen.size)}. The limit is ${MAX_MB} MB.`, true);
  if (!chosen.size) return say("That file is empty. Choose one with something in it.", true);
  file = chosen;
  $("slip-name").textContent = file.name;
  $("slip-size").textContent = formatSize(file.size);
  $("prompt").textContent = "Click to swap the file";
  box.classList.add("loaded");
  say("");
}

$("file").addEventListener("change", (event) => chooseFile(event.target.files[0]));

// The whole page accepts a dropped file, not only the box.
let depth = 0;
addEventListener("dragenter", (event) => { event.preventDefault(); depth++; sender.classList.add("dragging"); });
addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; sender.classList.remove("dragging"); } });
addEventListener("dragover", (event) => event.preventDefault());
addEventListener("drop", (event) => {
  event.preventDefault();
  depth = 0;
  sender.classList.remove("dragging");
  chooseFile(event.dataTransfer.files[0]);
});

// ---------------------------------------------------------- uploading

function sendToStorage({ url, fields }, locked, onProgress) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    Object.entries(fields).forEach(([name, value]) => form.append(name, value));
    form.append("file", locked, "locked"); // S3 requires the file to be the last field
    const request = new XMLHttpRequest(); // fetch cannot report upload progress
    request.open("POST", new URL(url, ROOT));
    request.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total);
    request.onload = () => (request.status < 300 ? resolve() : reject(new Error("Storage refused the file. Try again.")));
    request.onerror = () => reject(new Error("The upload was interrupted. Check your connection and try again."));
    request.send(form);
  });
}

sender.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy || sender.dataset.step === "done") return;
  if (!file) {
    say("Choose a file first.", true);
    $("file").focus();
    return;
  }
  try { opensIn(); } catch (error) { putMatchBack(); say(error.message, true); $("opens").focus(); return; }
  busy = true;
  if (!match.classList.contains("burning")) play("strike");
  sender.dataset.step = "sending";
  $("create").disabled = $("time").disabled = $("file").disabled = $("designs").disabled = true;
  say("Encrypting…");
  const lifetime = TIMES[$("time").value][0];
  try {
    const key = newKey();
    let clock = performance.now();
    const elapsed = () => { const ms = Math.round((performance.now() - clock) * 10) / 10; clock = performance.now(); return ms; };
    const locked = await lock(key, await file.arrayBuffer(), "file");
    const steps = [{ service: "browser", action: `Locked ${formatSize(file.size)} with AES-256`, ms: elapsed() }];
    const seal = await fingerprint(locked);
    steps.push({ service: "browser", action: "Took a SHA-256 fingerprint", ms: elapsed() });
    xrayNote({ name: "Encryption", kind: "browser", steps, ms: Math.round((steps[0].ms + steps[1].ms) * 10) / 10 });
    const note = $("note").value.trim();
    const created = await api("/files", {
      method: "POST",
      body: {
        name: await lockText(key, file.name.slice(-150), "name"),
        size: locked.size,
        expires_in: lifetime,
        opens_in: opensIn(),
        max_downloads: Number($("limit").value),
        password: $("password").value,
        note: note && await lockText(key, note, "note"),
        design: sender.dataset.design,
      },
    });
    const sent = performance.now();
    await sendToStorage(created.upload, locked, (done) => say(`Uploading… ${Math.round(done * 100)}%`));
    const upload = Math.round(performance.now() - sent);
    xrayNote({ name: "Upload", kind: "browser", ms: upload, steps: [{ service: "browser", action: "Sent the locked file to storage", ms: upload }] });
    const { expires_at, opens_at } = await api(`/files/${created.file_id}/complete`, { method: "POST", token: created.owner_token });
    const record = { id: created.file_id, token: created.owner_token, key, fingerprint: seal, name: file.name, size: file.size, lifetime, expires_at, opens_at };
    saveFiles([record, ...loadFiles()]);
    showShare(record);
  } catch (error) {
    sender.dataset.step = "choose";
    say(error.message, true);
    putMatchBack();
  } finally {
    busy = false;
    $("create").disabled = $("time").disabled = $("file").disabled = $("designs").disabled = false;
  }
});

// ------------------------------------------------------ the lit fuse

function showShare(record) {
  const link = shareLink(record.id, record.key);
  sender.dataset.step = "done";
  $("link").value = link;
  $("open").href = link;
  $("qr-image").src = drawQr(link);
  $("share").hidden = $("qr").hidden = false;
  $("controls").hidden = $("time").hidden = $("designs").hidden = $("strike").hidden = true;
  $("file").disabled = true;
  say("");
  $("headline").focus({ preventScroll: true });
  scrollTo({ top: 0 });

  const now = () => Date.now() / 1000;
  let lit = 0;
  let over = false;
  const light = () => {
    $("headline").textContent = "The fuse is lit.";
    $("lead").textContent = `Anyone with this link can get ${record.name} until the fuse burns out.`;
    $("time-label").textContent = "Time left";
    $("sealed-note").hidden = true;
    fuse.lit = true;
    lit = performance.now();
    fireworks($("fuse"), $("qr"));
    $("blow-open").hidden = false;
  };
  if (record.opens_at > now()) {
    $("headline").textContent = "Sealed.";
    $("lead").textContent = `${record.name} opens on ${formatDate(record.opens_at)}. Then the fuse lights by itself.`;
    $("time-label").textContent = "Opens in";
    $("sealed-note").hidden = false;
    fuse.set(1);
    play("pop");
  } else {
    light();
  }

  const tick = () => {
    if (over) return undefined;
    if (!lit && record.opens_at > now()) {
      $("time-text").textContent = formatTime(record.opens_at - now());
      return setTimeout(tick, 250);
    }
    if (!lit) { play("strike"); light(); }
    const left = record.expires_at - now();
    fuse.set(left / record.lifetime);
    // Crackle at the start and in the last seconds, not for days on end.
    crackle(!blowing && left > 0 && (left < 10 || performance.now() - lit < 10000));
    $("time-text").textContent = formatTime(left);
    if (left > 0) return setTimeout(tick, 250);
    closeBlow();
    $("blow-open").hidden = true;
    fuse.lit = false;
    fuse.set(0);
    crackle(false);
    play("pop");
    burnAway($("qr"), 1800).then(() => { $("qr").hidden = true; });
    $("headline").textContent = "Burned out.";
    $("lead").textContent = `The link to ${record.name} has stopped working. Waiting for the cleanup job to destroy the file…`;
    waitForCertificate(record);
    $("link").closest(".link-row").hidden = $("open").hidden = true;
    document.querySelector("label[for=link]").hidden = true;
  };
  tick();

  $("blow-open").onclick = () => openBlow(async () => {
    // Stop the clock first, so the normal ending can't run as well.
    over = true;
    $("blow-open").hidden = true;
    try {
      await api(`/files/${record.id}`, { method: "DELETE", token: record.token, reason: "blown" });
    } catch (error) {
      if (error.status !== 404) {
        over = false;
        $("blow-open").hidden = false;
        say(`The file was not destroyed. ${error.message}`, true);
        tick();
        return;
      }
    }
    record.removed = true;
    saveFiles(loadFiles().map((f) => (f.id === record.id ? { ...f, removed: true, gone: now() } : f)));
    const spot = $("fuse").getBoundingClientRect();
    front.smoke(spot.left + fuse.x, spot.top + fuse.y);
    play("puff");
    crackle(false);
    fuse.lit = false;
    fuse.set(fuse.value);
    $("time-label").textContent = "Put out with";
    $("time-text").textContent = `${$("time-text").textContent} left`;
    $("headline").textContent = "Blown out.";
    $("lead").textContent = `${record.name} was destroyed.`;
    $("qr").hidden = $("open").hidden = true;
    $("link").closest(".link-row").hidden = true;
    document.querySelector("label[for=link]").hidden = true;
    await new Promise((resolve) => { setTimeout(resolve, 1500); });
    waitForCertificate(record, "Blown out.");
  });
}

// ------------------------------------------------- blowing out the fuse

let blowing = false;
let stopListening = null;

function closeBlow() {
  blowing = false;
  stopListening?.();
  stopListening = null;
  fuse.wind = 0;
  $("blow").hidden = true;
}

async function openBlow(putOut) {
  if (blowing) return;
  blowing = true;
  crackle(false); // the speakers must not be mistaken for a breath
  $("blow").hidden = false;
  $("blow-title").textContent = "Allow the microphone";
  $("breath-level").style.height = "0%";
  $("breath-progress").style.width = "0%";
  $("blow").scrollIntoView({ block: "nearest", behavior: "smooth" });
  const finish = () => { closeBlow(); putOut(); };
  $("blow-button").onclick = finish;
  $("blow-cancel").onclick = closeBlow;
  try {
    const stop = await listenForBlow({
      onBlown: finish,
      onChange: (level, progress) => {
        fuse.wind = Math.max(level * 0.8, progress);
        $("breath-level").style.height = `${level * 100}%`;
        $("breath-progress").style.width = `${progress * 100}%`;
      },
    });
    if (!blowing) { stop(); return; } // closed while the browser was asking
    stopListening = stop;
    $("blow-title").textContent = "Now blow, steadily";
  } catch {
    if (blowing) $("blow-title").textContent = "The microphone isn't available. Use the button.";
  }
}

async function waitForCertificate(record, title = "Gone for good.") {
  let certificate = null;
  try { certificate = await getCertificate(record); } catch { /* try again below */ }
  if (!certificate) { setTimeout(waitForCertificate, 3000, record, title); return; }
  $("headline").textContent = title;
  $("lead").textContent = `${record.name} was destroyed. Here is the signed certificate.`;
  $("certificate").href = certificateLink(certificate);
  $("certificate").hidden = false;
  $("seal").innerHTML = SEAL;
  $("seal").hidden = false;
  play("strike");
}

$("open-xray").addEventListener("click", () => {
  const button = document.querySelector(".switch[data-key=xray]");
  if (button.getAttribute("aria-pressed") !== "true") button.click();
});
$("copy").addEventListener("click", () => { $("link").select(); copyText($("link").value, $("copy")); });
$("again").addEventListener("click", () => location.reload());

sender.reset();
sender.elements.design.value = "classic";
showDesign();
showTime();
