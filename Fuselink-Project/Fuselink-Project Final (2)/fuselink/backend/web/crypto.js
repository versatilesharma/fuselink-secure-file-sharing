// End-to-end encryption with the browser's built-in Web Crypto API.
//
// Every link has its own random AES-256 key. The key is placed after the #
// in the link, and browsers never send that part to a server. So the server
// stores the file, its name and the message without being able to read them.

import { sha256 } from "./vendor/noble/sha2.js";

const LABEL = (text) => new TextEncoder().encode(text);

// Files are encrypted 4 MB at a time, so a big file never fills the memory.
// Layout: 7 random bytes, then the pieces, each with a 16-byte tamper check.
const PIECE = 4 * 1024 * 1024;
const CHECK = 16;
const START = 7;
export const plainSize = (locked) => locked - START - CHECK * Math.ceil((locked - START) / (PIECE + CHECK));

const toText = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""))
  .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const toBytes = (text) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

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

// Every piece is numbered and the last one is marked, so pieces can't be
// removed, repeated or put in another order without being noticed.
function pieceSettings(start, number, isLast) {
  const iv = new Uint8Array(12);
  iv.set(start);
  new DataView(iv.buffer).setUint32(START, number);
  iv[11] = isLast ? 1 : 0;
  return { name: "AES-GCM", iv, additionalData: LABEL("file") };
}

export async function lockFile(keyText, file, onProgress) {
  const key = await useKey(keyText, "encrypt");
  const start = crypto.getRandomValues(new Uint8Array(START));
  const hash = sha256.create().update(start);
  const parts = [start];
  for (let at = 0, number = 0; at < file.size; at += PIECE, number++) {
    const piece = await file.slice(at, at + PIECE).arrayBuffer();
    const locked = await crypto.subtle.encrypt(pieceSettings(start, number, at + PIECE >= file.size), key, piece);
    hash.update(new Uint8Array(locked));
    parts.push(new Blob([locked])); // the browser may move this to disk
    onProgress(Math.min(1, (at + PIECE) / file.size));
  }
  const fingerprint = Array.from(hash.digest(), (b) => b.toString(16).padStart(2, "0")).join("");
  return { locked: new Blob(parts), fingerprint };
}

// Unlocks a file while it is still arriving. add() takes bytes of any length.
export async function fileUnlocker(keyText, total) {
  const key = await useKey(keyText, "decrypt");
  const parts = [];
  let waiting = [];
  let length = 0;
  let start = null;
  let done = 0;
  let number = 0;

  const take = (size) => {
    const bytes = new Uint8Array(size);
    let at = 0;
    while (at < size) {
      const first = waiting[0];
      const part = first.subarray(0, size - at);
      bytes.set(part, at);
      at += part.length;
      if (part.length === first.length) waiting.shift(); else waiting[0] = first.subarray(part.length);
    }
    length -= size;
    done += size;
    return bytes;
  };

  return {
    async add(bytes) {
      waiting.push(bytes);
      length += bytes.length;
      if (!start && length >= START) start = take(START);
      while (start && done < total) {
        const size = Math.min(PIECE + CHECK, total - done);
        if (length < size) return;
        const piece = take(size);
        parts.push(new Blob([await crypto.subtle.decrypt(pieceSettings(start, number++, done === total), key, piece)]));
      }
    },
    finish() {
      if (done !== total || length) throw new Error("The file arrived incomplete. Try again.");
      return parts;
    },
  };
}
