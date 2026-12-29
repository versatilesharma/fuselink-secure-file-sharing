// X-ray mode: a panel that shows what really happens behind the page.
// Function names, steps and timings come from the server with each reply
// (see record_steps in common.py). Nothing here is acted out.

const ROOT = new URL("./", import.meta.url).href;
const root = document.documentElement;
export const isXray = () => root.dataset.xray === "on";

// What each AWS call means in plain words.
const MEANING = {
  "dynamodb GetItem": "Read a record", "dynamodb PutItem": "Saved a record",
  "dynamodb UpdateItem": "Updated a record", "dynamodb DeleteItem": "Deleted the record",
  "dynamodb BatchGetItem": "Read several records", "dynamodb Scan": "Searched all records",
  "s3 HeadObject": "Asked if the file exists", "s3 GetObject": "Read the locked file",
  "s3 DeleteObject": "Deleted the file", "python Fingerprint": "Took a SHA-256 fingerprint",
  "python Sign": "Signed the certificate",
};
const SERVICES = { dynamodb: "DynamoDB", s3: "S3", python: "Python", browser: "Browser" };

// -------------------------------------------------------- the history

const STORE = "fuselink-xray-log";
let log = [];
try { log = JSON.parse(sessionStorage.getItem(STORE)) || []; } catch { /* storage is off */ }
let chosen = null; // null means "always show the newest"

export function note(entry, quiet = false) {
  if (!isXray()) return;
  const item = { status: "", ms: 0, steps: [], count: 1, kind: "lambda", id: `${Date.now()}${Math.random()}`, ...entry };
  // Repeated checks update one line and don't push out the interesting ones.
  const old = quiet && log.find((e) => e.quiet && e.name === item.name);
  if (old) Object.assign(old, item, { id: old.id, count: old.count + 1, quiet });
  else log.push({ ...item, quiet });
  log = log.slice(-24);
  try { sessionStorage.setItem(STORE, JSON.stringify(log)); } catch { /* storage is off */ }
  drawLog();
}

export function noteReply(response, quiet) {
  try {
    const trace = JSON.parse(response.headers.get("X-Fuselink-Trace"));
    if (trace) note({ name: `${trace.function}.py`, ms: trace.ms, steps: trace.steps, status: response.status }, quiet);
  } catch { /* no trace was sent */ }
}

// ---------------------------------------------------------- the panel

const make = (tag, className, text = "") => Object.assign(document.createElement(tag), { className, textContent: text });
let panel;

function build() {
  const simulated = document.body.dataset.aws === "simulated";
  panel = make("section", "xray");
  panel.setAttribute("aria-label", "X-ray mode");
  panel.innerHTML = `
    <header><h2>X-ray</h2><p>${simulated ? "Real Python code and real timings. AWS is simulated here." : "Live from Amazon Web Services."}</p>
      <button type="button">Close</button></header>
    <div class="film">
      <div><h3>What ran</h3><ol class="x-log"></ol></div>
      <div><h3 class="x-title">Inside the function</h3><ol class="x-steps"></ol></div>
      <div class="x-store"><h3>What the server stores</h3><div class="x-data"></div></div>
    </div>`;
  panel.querySelector("button").addEventListener("click", () => document.querySelector(".switch[data-key=xray]").click());
  document.body.append(panel);
}

const KINDS = { lambda: "Lambda", browser: "Your browser", schedule: "Scheduled job" };

function drawLog() {
  if (!panel) return;
  const list = panel.querySelector(".x-log");
  const items = [...log].reverse().sort((a, b) => Boolean(a.quiet) - Boolean(b.quiet));
  const current = items.find((e) => e.id === chosen) || items[0];
  list.replaceChildren(...items.map((entry) => {
    const row = make("li", "");
    const button = make("button", entry === current ? "now" : "");
    button.type = "button";
    button.append(make("b", "", entry.name), make("span", `kind ${entry.kind}`, KINDS[entry.kind]),
      make("span", "x-ms", `${entry.status >= 400 ? `refused (${entry.status})  ` : ""}${entry.count > 1 ? `${entry.count} times  ` : ""}${entry.ms ? `${entry.ms} ms` : ""}`));
    button.addEventListener("click", () => { chosen = entry.id; drawLog(); });
    row.append(button);
    return row;
  }));
  if (!items.length) list.append(make("li", "x-empty", "Use the page and each step will appear here."));

  panel.querySelector(".x-title").textContent = current ? `Inside ${current.name}` : "Inside the function";
  const steps = current?.steps || [];
  const longest = Math.max(1, ...steps.map((s) => s.ms));
  panel.querySelector(".x-steps").replaceChildren(...steps.map((step) => {
    const row = make("li", step.ok === false ? "failed" : "");
    const bar = make("i", step.service);
    bar.style.width = `${Math.max(2, (step.ms / longest) * 100)}%`;
    row.append(make("b", "", MEANING[`${step.service} ${step.action}`] || step.action),
      make("span", "x-ms", `${SERVICES[step.service] || step.service}${MEANING[`${step.service} ${step.action}`] && step.service !== "python" ? ` ${step.action}` : ""}${step.ms ? `, ${step.ms} ms` : ""}`), bar);
    return row;
  }));
  if (current && !steps.length) panel.querySelector(".x-steps").append(make("li", "x-empty", "No AWS calls were needed."));
}

// ---------------------------------------------- the stored file, live

function watched() {
  let files = [];
  try { files = JSON.parse(localStorage.getItem("fuselink-files")) || []; } catch { /* storage is off */ }
  const id = location.pathname.match(/\/f\/([\w-]+)$/)?.[1];
  return id ? files.find((f) => f.id === id) || { foreign: true } : files.find((f) => f.key);
}

function drawStore(file, view) {
  const box = panel.querySelector(".x-data");
  if (!file) return box.replaceChildren(make("p", "x-empty", "Send a file to see what the server keeps."));
  if (file.foreign) return box.replaceChildren(make("p", "x-empty", "Only the sender's browser may look inside this file."));
  if (!view.record) {
    const gone = make("div", "x-gone");
    gone.append(make("b", "", "Nothing"), make("p", "", `The record and the file for ${file.name} no longer exist.`));
    return box.replaceChildren(gone);
  }
  const versus = make("dl", "x-versus");
  versus.append(make("dt", "", "You see"), make("dd", "", file.name), make("dt", "", "Server sees"), make("dd", "cipher", view.record.name));
  const bytes = make("pre", "x-bytes");
  bytes.textContent = view.sample
    ? view.sample.match(/.{1,32}/g).map((line, i) => `${(i * 16).toString(16).padStart(4, "0")}  ${line.match(/../g).join(" ")}`).join("\n")
    : "The file has not arrived yet.";
  const record = make("dl", "x-record");
  for (const [name, value] of Object.entries(view.record).sort(([a], [b]) => a.localeCompare(b))) {
    if (name !== "name") record.append(make("dt", "", name), make("dd", "", value === "" ? "(empty)" : String(value)));
  }
  box.replaceChildren(versus, make("h4", "", "First bytes of the file in S3"), bytes, make("h4", "", "Record in DynamoDB"), record);
}

async function look() {
  if (!isXray() || document.hidden) return;
  const file = watched();
  if (!file || file.foreign) return drawStore(file);
  try {
    const response = await fetch(`${ROOT}api/files/${file.id}/xray`, { headers: { "X-Owner-Token": file.token } });
    if (response.ok) drawStore(file, await response.json());
  } catch { /* try again on the next round */ }
}

function apply() {
  if (isXray() && !panel) build();
  if (!panel) return;
  panel.hidden = !isXray();
  if (isXray()) { drawLog(); look(); }
}
addEventListener("fuselink-settings", apply);
setInterval(look, 2000);
apply();
