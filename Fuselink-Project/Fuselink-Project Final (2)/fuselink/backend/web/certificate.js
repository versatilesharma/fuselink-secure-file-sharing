import { $, api, copyText, formatSize, keyFromLink, loadFiles } from "./common.js";
import { certificateLink } from "./certificates.js";
import { plainSize } from "./crypto.js";
import { SEAL } from "./designs.js";
import { front } from "./effects.js";
import { drawQr } from "./qr.js";
import { play } from "./sound.js";

const text = keyFromLink();
const time = (seconds) => new Date(seconds * 1000).toLocaleString("en-IN", { dateStyle: "long", timeStyle: "medium" });

function showVerdict(genuine, message) {
  const verdict = $("verdict");
  verdict.className = `verdict ${genuine ? "genuine" : "forged"}`;
  verdict.textContent = message;
  $("seal").classList.toggle("broken", !genuine);
}

function fill(details) {
  const mine = loadFiles().find((file) => file.id === details.id);
  const rows = [
    ...(mine ? [["File", mine.name]] : []),
    ["Size", formatSize(plainSize(details.size))],
    ["Sent", time(details.sent)],
    ["Destroyed", time(details.destroyed)],
    ["Reason", { expired: "The fuse burned out", blown: "Blown out by the sender" }[details.reason] || "Deleted by the sender"],
    ["Downloads before that", details.downloads],
    ["Fingerprint of the locked file (SHA-256)", (details.fingerprint.match(/.{1,8}/g) || ["Not available"]).join(" ")],
  ];
  $("facts").replaceChildren(...rows.map(([label, value]) => {
    const group = document.createElement("div");
    group.append(Object.assign(document.createElement("dt"), { textContent: label }), Object.assign(document.createElement("dd"), { textContent: value }));
    return group;
  }));
  if (mine?.fingerprint) {
    $("match").textContent = mine.fingerprint === details.fingerprint
      ? "The fingerprint matches the file you sent from this browser."
      : "The fingerprint is different from the file you sent from this browser.";
  }
}

// Change one fact but keep the old signature, as a forger would.
function forge(certificate) {
  const [body, signature] = certificate.split(".");
  const details = JSON.parse(atob(body.replaceAll("-", "+").replaceAll("_", "/")));
  details[details.length - 1] += 1; // the number of downloads
  return `${btoa(JSON.stringify(details)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")}.${signature}`;
}

const check = (certificate) => api("/certificates/verify", { method: "POST", body: { certificate } });

try {
  const { genuine, details } = await check(text);
  $("loading").hidden = true;
  $("paper").hidden = false;
  if (!genuine) {
    $("facts").hidden = $("tools").hidden = $("claim").hidden = $("code").hidden = true;
    showVerdict(false, "Not genuine. The certificate was changed, the link is incomplete, or the server's signing key has been replaced.");
  } else {
    $("seal").innerHTML = SEAL;
    fill(details);
    showVerdict(true, "Genuine. The signature matches these facts.");
    const link = certificateLink(text);
    $("code").src = drawQr(link, "L");
    $("copy").addEventListener("click", () => copyText(link, $("copy")));
    $("print").addEventListener("click", () => print());
    $("tamper").addEventListener("click", async () => {
      const forging = !$("tamper").dataset.on;
      $("tamper").disabled = true;
      try {
        const fake = forging ? forge(text) : text;
        const result = await check(fake);
        fill({ ...details, downloads: details.downloads + (forging ? 1 : 0) });
        showVerdict(result.genuine, result.genuine
          ? "Genuine. The signature matches these facts."
          : "Not genuine. The number of downloads was changed, so the signature no longer matches.");
        $("tamper").textContent = forging ? "Put it back" : "Try to forge it";
        if (forging) $("tamper").dataset.on = "yes"; else delete $("tamper").dataset.on;
        play("pop");
      } catch (error) {
        $("message").textContent = error.message;
      }
      $("tamper").disabled = false;
    });
    setTimeout(() => {
      const spot = $("seal").getBoundingClientRect();
      front.sparks(spot.left + spot.width / 2, spot.top + spot.height / 2, 50, 8);
    }, 450);
  }
} catch (error) {
  $("loading").textContent = error.message;
}
