import { $, api, copyText, formatDate, formatSize, formatTime, Fuse, loadFiles, ROOT, saveFiles, shareLink } from "./common.js";
import { bundle } from "./bundle.js";
import { lockFile, lockText, newKey } from "./crypto.js";
import { listenForBlow } from "./blow.js";
import { DESIGNS, SEAL } from "./designs.js";
import { burnAway, fireworks, front } from "./effects.js";
import { cheers } from "./cheers.js";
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
const MAX_FILES = 50;
let files = [];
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
  if (!files.length) { putMatchBack(); say("The match is ready. Choose a file first.", true); return; }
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

const totalSize = () => files.reduce((sum, file) => sum + file.size, 0);
const countFiles = (count) => `${count} ${count === 1 ? "file" : "files"}`;

function showFiles() {
  const many = files.length > 1;
  box.classList.toggle("loaded", files.length > 0);
  $("slip-name").textContent = many ? countFiles(files.length) : files[0]?.name || "";
  $("slip-size").textContent = files.length ? formatSize(totalSize()) : "";
  $("prompt").textContent = files.length ? "Click to add more files" : "Drop files here or click to choose";
  $("picked").hidden = !files.length;
  $("picked-title").textContent = `${countFiles(files.length)}, ${formatSize(totalSize())}`;
  $("picked-list").replaceChildren(...files.map((file) => {
    const row = document.createElement("li");
    const remove = Object.assign(document.createElement("button"), { type: "button", textContent: "✕" });
    remove.setAttribute("aria-label", `Remove ${file.name}`);
    remove.addEventListener("click", () => {
      if (busy) return;
      files = files.filter((other) => other !== file);
      showFiles();
      $("file").focus({ preventScroll: true });
    });
    row.append(Object.assign(document.createElement("b"), { textContent: file.name }), Object.assign(document.createElement("span"), { textContent: formatSize(file.size) }), remove);
    return row;
  }));
}

// New files join the ones already in the box. Copies are ignored.
function addFiles(chosen) {
  if (!chosen.length || busy || sender.dataset.step === "done") return;
  const mark = (file) => `${file.name}/${file.size}/${file.lastModified}`;
  const known = new Set(files.map(mark));
  const empty = chosen.filter((file) => !file.size);
  const next = [...files, ...chosen.filter((file) => file.size && !known.has(mark(file)))];
  const size = next.reduce((sum, file) => sum + file.size, 0);
  if (next.length > MAX_FILES) return say(`One link holds up to ${MAX_FILES} files. That would be ${next.length}.`, true);
  if (size > MAX_SIZE) return say(`One link holds up to ${formatSize(MAX_SIZE)}. That is ${formatSize(size - MAX_SIZE)} too much.`, true);
  files = next;
  showFiles();
  if (empty.length) say(`${empty[0].name} is empty, so it was left out.`, true); else say("");
}

$("file").addEventListener("change", (event) => {
  addFiles([...event.target.files]);
  event.target.value = ""; // so the same file can be chosen again after removing it
});

// The whole page accepts a dropped file, not only the box.
let depth = 0;
addEventListener("dragenter", (event) => { event.preventDefault(); depth++; sender.classList.add("dragging"); });
addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; sender.classList.remove("dragging"); } });
addEventListener("dragover", (event) => event.preventDefault());
addEventListener("drop", (event) => {
  event.preventDefault();
  depth = 0;
  sender.classList.remove("dragging");
  const items = [...event.dataTransfer.items].filter((item) => item.kind === "file");
  if (items.some((item) => item.webkitGetAsEntry?.()?.isDirectory)) {
    say("Folders can't be added. Open the folder and drop the files inside it.", true);
    return;
  }
  addFiles([...event.dataTransfer.files]);
});

// ---------------------------------------------------------- uploading

function sendPart({ url, fields }, part, onProgress) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    Object.entries(fields).forEach(([name, value]) => form.append(name, value));
    form.append("file", part, "locked"); // S3 requires the file to be the last field
    const request = new XMLHttpRequest(); // fetch cannot report upload progress
    request.open("POST", new URL(url, ROOT));
    request.upload.onprogress = (event) => onProgress(Math.min(event.loaded, part.size));
    request.onload = () => (request.status < 300 ? resolve() : reject(new Error("Storage refused the file. Try again.")));
    request.onerror = () => reject(new Error("The upload was interrupted. Check your connection and try again."));
    request.send(form);
  });
}

// Send the parts one after another. A part that fails gets two more tries.
async function sendToStorage({ uploads, part_size: partSize }, locked, onProgress) {
  for (const [number, upload] of uploads.entries()) {
    const start = number * partSize;
    const part = locked.slice(start, start + partSize);
    for (let tries = 1; ; tries++) {
      try {
        await sendPart(upload, part, (sent) => onProgress((start + sent) / locked.size));
        break;
      } catch (error) {
        if (tries === 3) throw error;
        await new Promise((resolve) => { setTimeout(resolve, tries * 1500); });
      }
    }
  }
}

// What the receiver is told about the files. It is encrypted like the rest.
// A very long list is cut short, but the total stays right.
function describeFiles(name) {
  const list = files.map((file) => [file.name.slice(-120), file.size]);
  let text;
  do {
    text = JSON.stringify({ name, count: files.length, files: list });
  } while (new TextEncoder().encode(text).length > 20000 && list.pop());
  return text;
}

sender.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy || sender.dataset.step === "done") return;
  if (!files.length) {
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
    const percent = (word) => (done) => say(`${word}… ${Math.round(done * 100)}%`);
    const steps = [];
    let content = files[0];
    let name = files[0].name.slice(-150);
    if (files.length > 1) {
      name = `${countFiles(files.length)}.zip`;
      content = await bundle(files, percent("Packing"));
      steps.push({ service: "browser", action: `Packed ${countFiles(files.length)} into one zip`, ms: elapsed() });
    }
    const size = totalSize();
    const { locked, fingerprint } = await lockFile(key, content, percent("Encrypting"));
    steps.push({ service: "browser", action: `Locked ${formatSize(size)} with AES-256 and took a SHA-256 fingerprint`, ms: elapsed() });
    xrayNote({ name: "Encryption", kind: "browser", steps, ms: Math.round(steps.reduce((sum, step) => sum + step.ms, 0) * 10) / 10 });
    const note = $("note").value.trim();
    const created = await api("/files", {
      method: "POST",
      body: {
        name: await lockText(key, describeFiles(name), "name"),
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
    await sendToStorage(created, locked, percent("Uploading"));
    const upload = Math.round(performance.now() - sent);
    xrayNote({ name: "Upload", kind: "browser", ms: upload, steps: [{ service: "browser", action: `Sent to storage in ${created.uploads.length} ${created.uploads.length === 1 ? "part" : "parts"}`, ms: upload }] });
    const { expires_at, opens_at } = await api(`/files/${created.file_id}/complete`, { method: "POST", token: created.owner_token });
    const record = { id: created.file_id, token: created.owner_token, key, fingerprint, name: files.length > 1 ? countFiles(files.length) : name, size, lifetime, expires_at, opens_at };
    saveFiles([record, ...loadFiles()]);
    say("");
    await cheers();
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
  $("picked").hidden = true;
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
showFiles();
sender.elements.design.value = "classic";
showDesign();
showTime();
