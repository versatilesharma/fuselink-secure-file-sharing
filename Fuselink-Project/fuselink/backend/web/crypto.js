// End-to-end encryption with the browser's built-in Web Crypto API.
//
// Every link has its own random AES-256 key. The key is placed after the #
// in the link, and browsers never send that part to a server. So the server
// stores the file, its name and the message without being able to read them.

const LABEL = (text) => new TextEncoder().encode(text);
export const OVERHEAD = 28; // 12 bytes of starting value + 16 bytes of tamper check

const toText = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""))
  .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const toBytes = (text) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

export async function fingerprint(blob) {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const newKey = () => toText(crypto.getRandomValues(new Uint8Array(32)));

function useKey(text, purpose) {
  if (!crypto.subtle) throw new Error("Encryption needs a secure address. Open the site with https or on localhost.");
  return crypto.subtle.importKey("raw", toBytes(text), "AES-GCM", false, [purpose]);
}

// The label ("file", "name" or "note") is part of the tamper check, so one
// encrypted value can't be swapped for another.
export async function lock(keyText, data, label) {
  const key = await useKey(keyText, "encrypt");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const locked = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: LABEL(label) }, key, data);
  return new Blob([iv, locked]);
}

export async function unlock(keyText, data, label) {
  const key = await useKey(keyText, "decrypt");
  const bytes = new Uint8Array(data);
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(0, 12), additionalData: LABEL(label) }, key, bytes.subarray(12));
}

export async function lockText(keyText, text, label) {
  const locked = await lock(keyText, new TextEncoder().encode(text), label);
  return toText(new Uint8Array(await locked.arrayBuffer()));
}

export async function unlockText(keyText, locked, label) {
  return new TextDecoder().decode(await unlock(keyText, toBytes(locked), label));
}
