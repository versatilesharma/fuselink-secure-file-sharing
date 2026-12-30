// Fetching, linking and drawing destruction certificates.

import { api, loadFiles, outer, ROOT, saveFiles } from "./common.js";
import { isXray, note } from "./xray.js";

export const certificateLink = (text) => (outer
  ? `${outer.origin}${outer.pathname}?certificate=1#${text}`
  : `${ROOT}certificate#${text}`);

// Ask for a certificate once. Returns null while the file still exists.
export async function getCertificate(file) {
  if (file.certificate) return file.certificate;
  try {
    const { certificate, steps } = await api(`/files/${file.id}/certificate`, { token: file.token, quiet: true });
    // The cleanup job runs on the server, so its steps arrive with the result.
    if (isXray() && !file.removed) {
      note({ name: "cleanup.py", kind: "schedule", steps, ms: Math.round(steps.reduce((sum, s) => sum + s.ms, 0) * 10) / 10 });
    }
    saveFiles(loadFiles().map((f) => (f.id === file.id ? { ...f, certificate } : f)));
    return certificate;
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}
