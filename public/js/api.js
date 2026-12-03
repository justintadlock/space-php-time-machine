// ---------- Mission control API: the server runs every mission and keeps the score ----------
// See public/functions/api/. The browser sends only which modules it loaded; it never sends a score.
async function call(path, body) {
  let res;
  try {
    res = await fetch("api/" + path, body === undefined
      ? { headers: { accept: "application/json" } }
      : { method: "POST", headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) { throw new Error("Lost contact with mission control. Check your connection and try again."); }
  const data = (res.headers.get("content-type") || "").includes("json") ? await res.json() : null;
  if (!res.ok) throw new Error((data && data.error) || "Mission control isn't answering (" + res.status + "). Try again in a moment.");
  return data;
}

export const Api = {
  mission: () => call("mission"),                                   // { eras, stageCount }
  flightLog: async () => (await call("flight-log")).entries,        // [{ id, name, score, mode, at }]
  newRun: (callsign, mode) => call("runs", { callsign, mode }),      // { id, callsign, mode, stages }
  stage: (id) => call("runs/" + id + "/stage", {}),                 // puzzle; starts the stage clock
  hint: (id) => call("runs/" + id + "/hint", {}),                   // { hint }
  launch: (id, placed) => call("runs/" + id + "/launch", { placed }) // { ok, ... }
};
