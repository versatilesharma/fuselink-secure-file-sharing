import { $, api, formatDate, formatSize, formatTime, Fuse, keyFromLink, ROOT, shareLink } from "./common.js";
import { OVERHEAD, unlock, unlockText } from "./crypto.js";
import { DESIGNS, REACTIONS, WAX_BOX } from "./designs.js";
import { burnAway, fireworks, front } from "./effects.js";
import { crackle, play } from "./sound.js";

const id = location.pathname.split("/").pop();
const key = keyFromLink();
const PICTURES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
let finished = false;

function showGone(title, text) {
  crackle(false);
  finished = true;
  $("loading").hidden = $("live").hidden = $("capsule").hidden = true;
  $("gone").hidden = false;
  $("gone-title").textContent = title;
  $("gone-text").textContent = text;
}

function showError(error) {
  if (error.code === "expired") {
    showGone("This link has burned out", "The time ran out and the file is being deleted. Ask the sender for a new link.");
  } else if (error.code === "limit_reached") {
    showGone("All downloads are used up", "The sender limited how many times this file can be downloaded. Ask them for a new link.");
  } else if (error.code === "put_out") {
    showGone("The sender put this out", "The file was destroyed before its time ran out. Ask the sender for a new link.");
  } else if (error.status === 404) {
    showGone("Nothing here any more", "The file has expired, was deleted, or the link was typed wrongly.");
  } else {
    showGone("The file didn't load", error.message);
  }
}

function describe(info) {
  const parts = [formatSize(info.size - OVERHEAD)];
  if (info.max_downloads) {
    const left = info.max_downloads - info.downloads;
    parts.push(`${left} ${left === 1 ? "download" : "downloads"} left`);
  }
  if (info.has_password) parts.push(info.has_note ? "password needed for the file and a message" : "password needed");
  $("details").textContent = parts.join(", ");
}

// Letters drift in one by one like smoke. Screen readers get plain text.
function writeInSmoke(note) {
  const box = $("note");
  if (!note || !box.hidden) return;
  const plain = Object.assign(document.createElement("span"), { className: "visually-hidden", textContent: `Message: ${note}` });
  const smoke = document.createElement("span");
  smoke.setAttribute("aria-hidden", "true");
  const pace = Math.min(55, 4000 / note.length);
  let count = 0;
  for (const word of note.split(" ")) {
    const group = document.createElement("span");
    group.className = "word";
    for (const letter of word) {
      const span = document.createElement("span");
      span.textContent = letter;
      span.style.animationDelay = `${300 + count++ * pace}ms`;
      group.append(span);
    }
    smoke.append(group, " ");
  }
  box.replaceChildren(plain, smoke);
  box.hidden = false;
}

function offerReactions() {
  if (!$("reactions").hidden) return;
  $("reactions").hidden = false;
  for (const [name, [emoji, label]] of Object.entries(REACTIONS)) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = emoji;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", async () => {
      const row = $("reaction-row");
      row.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      try {
        await api(`/files/${id}/react`, { method: "POST", body: { reaction: name } });
        button.classList.add("sent");
        $("reaction-text").textContent = "Reaction sent";
        const spot = button.getBoundingClientRect();
        front.sparks(spot.left + spot.width / 2, spot.top + spot.height / 2, 30, 7);
        play("pop");
      } catch (error) {
        $("reaction-text").textContent = error.message;
        row.querySelectorAll("button").forEach((b) => { b.disabled = false; });
      }
    });
    $("reaction-row").append(button);
  }
}

async function fetchLocked(url, size, onProgress) {
  const response = await fetch(new URL(url, ROOT));
  if (!response.ok) throw new Error("Storage didn't send the file. Try again.");
  const parts = [];
  let received = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new Blob(parts).arrayBuffer();
    parts.push(value);
    received += value.length;
    onProgress(Math.min(100, Math.round((received / size) * 100)));
  }
}

function saveFile(data, name) {
  const type = PICTURES[name.split(".").pop().toLowerCase()];
  const url = URL.createObjectURL(new Blob([data], { type: type || "application/octet-stream" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  if (type) {
    $("preview").src = url; // pictures are also shown on the page
    $("preview").hidden = false;
  } else {
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}

async function burnOut() {
  finished = true;
  crackle(false);
  play("pop");
  $("get").inert = true;
  await burnAway($("poster"));
  showError({ code: "expired" });
  $("poster").classList.add("arrive");
}

function inWords(seconds) {
  const [size, unit] = [[86400, "day"], [3600, "hour"], [60, "minute"]].find(([s]) => seconds >= s);
  const count = Math.round(seconds / size);
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

// Show the sealed box and wait. Resolves when the opening time has come.
function waitForOpening(info) {
  const early = info.now - Date.now() / 1000; // trust the server's clock, not this device's
  const design = DESIGNS[info.design] ? info.design : "classic";
  document.body.dataset.design = design;
  $("wax-box").innerHTML = WAX_BOX(design);
  $("opens").textContent = formatDate(info.opens_at);
  $("then").textContent = `After that, you have ${inWords(info.lifetime)} before it burns.`;
  $("count").innerHTML = ["days", "hours", "minutes", "seconds"].map((unit) => `<div><b></b><span>${unit}</span></div>`).join("");
  $("loading").hidden = true;
  $("capsule").hidden = false;

  $("calendar").onclick = () => {
    const stamp = (seconds) => `${new Date(seconds * 1000).toISOString().replace(/[-:]|\.\d+/g, "")}`;
    const link = shareLink(id, key);
    const event = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Fuselink//Time capsule//EN", "BEGIN:VEVENT", `UID:${id}@fuselink`,
      `DTSTAMP:${stamp(Date.now() / 1000)}`, `DTSTART:${stamp(info.opens_at)}`, `DTEND:${stamp(info.opens_at + 900)}`,
      "SUMMARY:Open the Fuselink time capsule", `DESCRIPTION:${link}`, "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Your time capsule is open", "TRIGGER:PT0M", "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const url = URL.createObjectURL(new Blob([event], { type: "text/calendar" }));
    Object.assign(document.createElement("a"), { href: url, download: "time-capsule.ics" }).click();
  };

  return new Promise((resolve) => {
    const tick = () => {
      const left = Math.max(0, Math.ceil(info.opens_at - early - Date.now() / 1000));
      const parts = [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];
      $("count").querySelectorAll("b").forEach((b, i) => { b.textContent = String(parts[i]).padStart(2, "0"); });
      if (left > 0) setTimeout(tick, 250); else resolve();
    };
    tick();
  });
}

async function openCapsule() {
  play("strike");
  $("wax-box").classList.add("open");
  const spot = $("wax-box").getBoundingClientRect();
  front.sparks(spot.left + spot.width / 2, spot.top + spot.height / 2, 90, 11);
  await new Promise((resolve) => { setTimeout(resolve, 1100); });
  $("capsule").hidden = true;
  fireworks($("poster"), $("poster"));
}

try {
  if (!/^[\w-]{43}$/.test(key)) throw new Error("The link is incomplete, so the file can't be unlocked. Copy the whole link again, including the part after #.");
  let info = await api(`/files/${encodeURIComponent(id)}`);
  if (info.sealed) {
    while (info.sealed) {
      await waitForOpening(info);
      await new Promise((resolve) => { setTimeout(resolve, 400); });
      info = await api(`/files/${encodeURIComponent(id)}`);
    }
    await openCapsule();
  }
  if (info.max_downloads && info.downloads >= info.max_downloads) {
    throw Object.assign(new Error(), { code: "limit_reached" });
  }
  // The name is encrypted too, so this also proves that the key is right.
  let name;
  try {
    name = await unlockText(key, info.name, "name");
  } catch {
    throw new Error(crypto.subtle
      ? "The link is incomplete, so the file can't be unlocked. Copy the whole link again, including the part after #."
      : "Unlocking needs a secure address. Open this link with https.");
  }
  const secret = info.note && await unlockText(key, info.note, "note");
  $("loading").hidden = true;
  $("live").hidden = false;
  const design = DESIGNS[info.design] ? info.design : "classic";
  document.body.dataset.design = design;
  $("emblem").innerHTML = DESIGNS[design].art;
  $("name").textContent = name;
  $("password-field").hidden = !info.has_password;
  describe(info);
  writeInSmoke(secret);
  const opened = performance.now();

  const fuse = new Fuse($("fuse"), { lit: true });
  const tick = () => {
    if (finished) return;
    const left = info.expires_at - Date.now() / 1000;
    if (left <= 0) return burnOut();
    fuse.set(left / info.lifetime);
    crackle(left < 10 || performance.now() - opened < 10000);
    $("timer").textContent = formatTime(left);
    setTimeout(tick, 250);
  };
  tick();

  // Notice within a few seconds if the sender destroys the file early.
  const watch = async () => {
    if (finished) return;
    try {
      if (!document.hidden) await api(`/files/${id}`, { quiet: true });
    } catch (error) {
      if (error.status === 404 && !finished && info.expires_at > Date.now() / 1000) {
        const spot = $("fuse").getBoundingClientRect();
        fuse.lit = false;
        fuse.set(fuse.value);
        front.smoke(spot.left + fuse.x, spot.top + fuse.y);
        play("puff");
        finished = true;
        crackle(false);
        setTimeout(() => { showError({ code: "put_out" }); $("poster").classList.add("arrive"); }, 1300);
        return;
      }
    }
    setTimeout(watch, 5000);
  };
  setTimeout(watch, 5000);

  $("get").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.target.querySelector("button");
    const message = $("message");
    button.disabled = true;
    message.classList.remove("error");
    message.textContent = "Checking…";
    try {
      const { url, note } = await api(`/files/${id}/download`, { method: "POST", body: { password: $("password").value } });
      info.downloads++;
      describe(info);
      if (note) writeInSmoke(await unlockText(key, note, "note"));
      const locked = await fetchLocked(url, info.size, (percent) => { message.textContent = `Downloading… ${percent}%`; });
      message.textContent = "Unlocking…";
      saveFile(await unlock(key, locked, "file"), name);
      message.textContent = "Unlocked and saved to your downloads.";
      offerReactions();
    } catch (error) {
      if ([404, 410].includes(error.status)) return showError(error);
      message.textContent = error.message;
      message.classList.add("error");
      if (info.has_password) $("password").select();
    } finally {
      button.disabled = false;
    }
  });
} catch (error) {
  showError(error);
}
