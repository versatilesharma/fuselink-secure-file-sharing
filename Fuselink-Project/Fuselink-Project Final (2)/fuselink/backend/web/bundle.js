// Packs several files into one ordinary .zip, without compressing them.
//
// The result is a Blob that points at the original files, so even a large
// bundle takes almost no memory. Any computer or phone can open it.

const TABLE = new Uint32Array(256).map((_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});

// A zip needs a checksum of every file before the file itself.
async function checksum(file, onRead) {
  let sum = ~0;
  const step = 4 * 1024 * 1024;
  for (let at = 0; at < file.size; at += step) {
    const bytes = new Uint8Array(await file.slice(at, at + step).arrayBuffer());
    for (let i = 0; i < bytes.length; i++) sum = (sum >>> 8) ^ TABLE[(sum ^ bytes[i]) & 255];
    onRead(bytes.length);
  }
  return ~sum >>> 0;
}

// Two files called notes.pdf become notes.pdf and notes (2).pdf.
function uniqueNames(files) {
  const used = new Set();
  return files.map((file) => {
    const clean = file.name.replace(/[\\/:*?"<>|]/g, "_");
    const dot = clean.lastIndexOf(".") > 0 ? clean.lastIndexOf(".") : clean.length;
    let name = clean;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${clean.slice(0, dot)} (${n})${clean.slice(dot)}`;
    used.add(name.toLowerCase());
    return name;
  });
}

function record(signature, fields) {
  const view = new DataView(new ArrayBuffer(4 + fields.reduce((sum, [size]) => sum + size, 0)));
  view.setUint32(0, signature, true);
  let at = 4;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true); else view.setUint32(at, value, true);
    at += size;
  }
  return view.buffer;
}

export async function bundle(files, onProgress) {
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const names = uniqueNames(files);
  const parts = [];
  const index = [];
  let offset = 0;
  let read = 0;
  for (const [i, file] of files.entries()) {
    const sum = await checksum(file, (count) => { read += count; onProgress(read / total); });
    const name = new TextEncoder().encode(names[i]);
    const d = new Date(file.lastModified);
    const year = Math.min(2107, Math.max(1980, d.getFullYear())) - 1980;
    const shared = [
      [2, 20], [2, 0x0800], [2, 0], // version, names are UTF-8, no compression
      [2, (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)],
      [2, (year << 9) | ((d.getMonth() + 1) << 5) | d.getDate()],
      [4, sum], [4, file.size], [4, file.size], [2, name.length], [2, 0],
    ];
    parts.push(record(0x04034b50, shared), name, file);
    index.push(record(0x02014b50, [[2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), name);
    offset += 30 + name.length + file.size;
  }
  const list = new Blob(index);
  const end = record(0x06054b50, [[2, 0], [2, 0], [2, files.length], [2, files.length], [4, list.size], [4, offset], [2, 0]]);
  return new Blob([...parts, list, end]);
}
