import { $, api, copyText, formatDate, formatSize, formatTime, Fuse, loadFiles, saveFiles, shareLink } from "./common.js";
import { plainSize } from "./crypto.js";
import { REACTIONS } from "./designs.js";
import { front } from "./effects.js";
import { play } from "./sound.js";
import { certificateLink, getCertificate } from "./certificates.js";

const rows = new Map();
const now = () => Date.now() / 1000;

function forget(id, removed = false) {
  // Kept in the browser's list, so the certificate can still be shown.
  saveFiles(loadFiles().map((file) => (file.id === id ? { ...file, removed, gone: file.gone || now() } : file)));
  rows.get(id)?.element.remove();
  rows.delete(id);
  $("empty").hidden = rows.size > 0;
  showBurned();
}

function addRow(file) {
  const element = $("row").content.firstElementChild.cloneNode(true);
  const find = (selector) => element.querySelector(selector);
  const link = shareLink(file.id, file.key);
  find(".file-name").textContent = file.name;
  find(".file-name").href = link;
  find(".file-meta").textContent = formatSize(file.size);
  find(".copy").addEventListener("click", (event) => copyText(link, event.currentTarget));

  // Two clicks to delete, so a slip of the mouse can't destroy a file.
  const remove = find(".delete");
  remove.setAttribute("aria-label", `Delete ${file.name}`);
  remove.addEventListener("click", async () => {
    if (!remove.dataset.sure) {
      remove.dataset.sure = "yes";
      remove.textContent = "Delete for good?";
      setTimeout(() => { delete remove.dataset.sure; remove.textContent = "Delete"; }, 4000);
      return;
    }
    remove.disabled = true;
    try {
      await api(`/files/${file.id}`, { method: "DELETE", token: file.token });
      $("message").textContent = `Deleted ${file.name}.`;
      forget(file.id, true);
      showStats();
    } catch (error) {
      if (error.status === 404) return forget(file.id);
      $("message").textContent = error.message;
      remove.disabled = false;
    }
  });

  $("files").append(element);
  rows.set(file.id, { file, element, fuse: new Fuse(find(".fuse"), { lit: true, height: 44 }) });
}

// New reactions float up from the row they belong to.
function showReactions(row, reactions) {
  const place = row.element.querySelector(".file-reactions");
  const entries = Object.entries(reactions).filter(([name]) => REACTIONS[name]);
  place.textContent = entries.map(([name, count]) => `${REACTIONS[name][0]} ${count}`).join("   ");
  if (row.reactions) {
    for (const [name, count] of entries) {
      const extra = Math.min(8, count - (row.reactions[name] || 0));
      for (let i = 0; i < extra; i++) {
        const float = Object.assign(document.createElement("span"), { className: "float", textContent: REACTIONS[name][0] });
        float.style.left = `${Math.random() * 60}%`;
        float.style.animationDelay = `${i * 180}ms`;
        float.addEventListener("animationend", () => float.remove());
        row.element.append(float);
        play("pop");
      }
    }
  }
  row.reactions = reactions;
}

async function refresh() {
  await Promise.all([...rows.values()].map(async (row) => {
    const { file, element } = row;
    try {
      const info = await api(`/files/${file.id}`, { quiet: true });
      if (info.sealed) {
        element.querySelector(".file-meta").textContent = `Sealed until ${formatDate(info.opens_at)}`;
        return;
      }
      const limit = info.max_downloads ? ` of ${info.max_downloads}` : "";
      const word = info.downloads === 1 && !limit ? "download" : "downloads";
      element.querySelector(".file-meta").textContent = `${formatSize(plainSize(info.size))}, ${info.downloads}${limit} ${word}`;
      showReactions(row, info.reactions);
    } catch (error) {
      if ([404, 410].includes(error.status)) forget(file.id);
    }
  }));
}

// Two matchsticks per day. Hover or focus a day to read its numbers.
function drawChart(days) {
  const top = Math.max(4, ...days.flatMap((day) => [day.uploads, day.downloads]));
  if (!$("chart").children.length) {
    $("chart").innerHTML = days.map(() => `<div class="day" tabindex="0"><div class="plot">
      <div class="stick up"><b></b></div><div class="stick down"><b></b></div></div>
      <span class="day-name"></span><div class="tip-box"></div></div>`).join("");
  }
  const rows = days.map((day, i) => {
    const column = $("chart").children[i];
    const date = new Date(`${day.date}T12:00`);
    const full = date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
    const sticks = column.querySelectorAll(".stick");
    [day.uploads, day.downloads].forEach((value, k) => {
      sticks[k].style.height = `${(value / top) * 78}%`;
      sticks[k].classList.toggle("none", !value);
      sticks[k].firstElementChild.textContent = value || "";
    });
    column.querySelector(".day-name").textContent = i === days.length - 1 ? "Today" : date.toLocaleDateString("en-IN", { weekday: "short" });
    const summary = `Files sent: ${day.uploads}, downloads: ${day.downloads}`;
    column.querySelector(".tip-box").innerHTML = `<b>${full}</b><br>Files sent: ${day.uploads}<br>Downloads: ${day.downloads}`;
    column.setAttribute("aria-label", `${full}. ${summary}`);
    return `<tr><td>${full}</td><td>${day.uploads}</td><td>${day.downloads}</td></tr>`;
  });
  $("chart-table").innerHTML = rows.join("");
}

async function showStats() {
  try {
    const s = await api("/stats", { quiet: true });
    drawChart(s.days);
    const items = [["Files sent", s.uploads], ["Downloads", s.downloads], ["Data carried", formatSize(s.bytes)], ["Files destroyed", s.removed]];
    $("stats").replaceChildren(...items.map(([label, value]) => {
      const group = document.createElement("div");
      group.append(Object.assign(document.createElement("dt"), { textContent: label }), Object.assign(document.createElement("dd"), { textContent: value }));
      return group;
    }));
  } catch (error) {
    $("message").textContent = error.message;
  }
}

// Destroyed files. The certificate appears once the cleanup job has run.
const burned = new Map();
async function showBurned() {
  const month = now() - 30 * 86400;
  // A file with no certificate after an hour was lost in a server restart.
  const files = loadFiles().filter((f) => (f.gone || f.expires_at <= now()) && f.expires_at > month
    && (f.certificate || (f.gone || f.expires_at) > now() - 3600));
  $("ashes").hidden = !files.length;
  for (const file of files) {
    if (burned.get(file.id) === "done") continue;
    let row = document.getElementById(`burned-${file.id}`);
    if (!row) {
      row = Object.assign(document.createElement("li"), { id: `burned-${file.id}` });
      row.append(Object.assign(document.createElement("b"), { textContent: file.name }), Object.assign(document.createElement("span"), { textContent: "Waiting for the cleanup job…" }));
      $("burned").prepend(row);
    }
    if (burned.get(file.id) === "asking") continue;
    burned.set(file.id, "asking");
    let certificate = null;
    try { certificate = await getCertificate(file); } catch { /* ask again next time */ }
    burned.set(file.id, certificate ? "done" : "waiting");
    if (certificate) {
      const link = Object.assign(document.createElement("a"), { textContent: "View certificate", href: certificateLink(certificate), target: "_blank", rel: "noopener" });
      row.lastElementChild.replaceWith(link);
    }
  }
}

function tick() {
  for (const { file, element, fuse } of [...rows.values()]) {
    const left = file.expires_at - now();
    if (left <= 0) {
      const spot = element.getBoundingClientRect();
      front.sparks(spot.left + spot.width / 2, spot.top + spot.height / 2, 60, 9);
      play("pop");
      forget(file.id);
      continue;
    }
    const sealed = file.opens_at > now();
    fuse.lit = !sealed;
    fuse.set(left / file.lifetime);
    element.querySelector(".file-time").textContent = sealed ? `Opens in ${formatTime(file.opens_at - now())}` : formatTime(left);
  }
}

loadFiles().filter((file) => file.expires_at > now() && !file.gone).forEach(addRow);
$("empty").hidden = rows.size > 0;
tick();
refresh();
showStats();
showBurned();
setInterval(tick, 500);
setInterval(() => { if (!document.hidden) { refresh(); showStats(); showBurned(); } }, 4000);
