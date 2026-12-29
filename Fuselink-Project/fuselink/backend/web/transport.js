// Sends a request to the backend and returns { status, data, trace }.
//
// Normally this is a plain API call. Some hosts, such as Streamlit Community
// Cloud, remove custom headers and replace error replies with a blank page.
// There, everything travels inside the body of one ordinary POST instead.

export const ROOT = new URL("./", import.meta.url).href;
const wrapped = document.body.dataset.transport === "wrapped";

export async function callServer(path, { method = "GET", body, headers = {} } = {}) {
  if (wrapped) {
    const response = await fetch(`${ROOT}call`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ method, path: `/api${path}`, body: body ?? {}, headers }),
    });
    if (!response.ok) return { status: response.status, data: {}, trace: null };
    return response.json();
  }
  const response = await fetch(`${ROOT}api${path}`, {
    method,
    headers: { ...(body && { "Content-Type": "application/json" }), ...headers },
    body: body && JSON.stringify(body),
  });
  let trace = null;
  try { trace = JSON.parse(response.headers.get("X-Fuselink-Trace")); } catch { /* none was sent */ }
  return { status: response.status, data: await response.json().catch(() => ({})), trace };
}
