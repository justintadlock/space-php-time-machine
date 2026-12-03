// Mission runs. The server picks the stages, hands out each puzzle, times it, checks every launch
// and keeps the score. The browser never sends a score.
//
//   POST /api/runs                 { callsign, mode }  → { id, callsign, mode, stages: [{ title, release, era }] }
//                                                        400 for a callsign that isn't allowed, 429 over the start limits
//   POST /api/runs/:id/stage                            → puzzle + objective for the current stage; starts its clock
//   POST /api/runs/:id/hint                             → { hint, docs }  (costs 20 fuel on this stage)
//   POST /api/runs/:id/launch      { placed: [tileId] } → { ok: false, right, marks, diag } or the stage result
//                                                        (feature, concept, lesson, docs, decoys and why they fail)
//                                                        425 if sooner than a person could play (see minLaunchMs)
//
// Tile ids are random per run and stage, so knowing "stage 1 is s, r" doesn't help a script.
import { ERAS, STAGES } from "../../_lib/stages.js";
import { db, first, run, token, json } from "../../_lib/db.js";
import { judge, stageScore, minLaunchMs } from "../../_lib/scoring.js";
import { cleanCallsign } from "../../_lib/callsign.js";
import { visitorId, checkStartLimit } from "../../_lib/limits.js";

const MODES = new Set(["standard", "tour"]);
const DAY = 24 * 60 * 60 * 1000;
const slotCount = (S) => S.build.filter((l) => l.includes("@")).length;
// The feature name is part of the answer, so it's only revealed once the stage is cleared.
const meta = (S) => ({ title: S.title, release: S.release, era: S.era });
const decoys = (S) => Object.keys(S.tiles).filter((id) => !S.answers.some((a) => a.includes(id)));

export async function POST(request, { env, params }) {
  const parts = String(params.splat ?? params.rest ?? "").split("/").filter(Boolean);
  const DB = await db(env);
  if (parts.length === 0) return create(DB, request, env);
  if (parts.length !== 2 || !/^[0-9a-f]{32}$/.test(parts[0])) return json({ error: "Not found." }, 404);

  const row = await first(DB, "SELECT * FROM runs WHERE id = ?", parts[0]);
  if (!row) return json({ error: "Unknown run." }, 404);
  const r = { ...row, stage_index: Number(row.stage_index), hint: Number(row.hint) === 1, wrong: Number(row.wrong), total: Number(row.total) };
  const ids = JSON.parse(r.stage_ids);
  if (r.finished_at != null || r.stage_index >= ids.length) return json({ error: "This mission is already complete." }, 409);
  if (Date.now() - Number(r.created_at) > DAY) return json({ error: "This mission has expired. Start a new one." }, 410);
  const S = STAGES[ids[r.stage_index]];

  switch (parts[1]) {
    case "stage": return startStage(DB, r, S);
    case "hint": return hint(DB, r, S);
    case "launch": return launch(DB, r, S, ids, request);
    default: return json({ error: "Not found." }, 404);
  }
}

async function create(DB, request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ error: "Send JSON." }, 400); }
  const mode = String(body?.mode ?? "");
  if (!MODES.has(mode)) return json({ error: "Unknown mode." }, 400);
  const { callsign, error } = cleanCallsign(body?.callsign);
  if (error) return json({ error }, 400);

  const visitor = await visitorId(request, env);
  const limited = await checkStartLimit(DB, first, visitor);
  if (limited) return json(limited, 429, { "retry-after": String(limited.retryAfter) });

  // Housekeeping: now and then, drop abandoned runs older than a day. Finished runs are kept.
  if (Math.random() < 0.02) await run(DB, "DELETE FROM runs WHERE finished_at IS NULL AND created_at < ?", Date.now() - DAY);

  const ids = mode === "tour"
    ? STAGES.map((_, i) => i)
    : ERAS.map((_, e) => { const pool = STAGES.flatMap((s, i) => (s.era === e ? [i] : [])); return pool[Math.floor(Math.random() * pool.length)]; });
  const id = token(16);
  await run(DB, "INSERT INTO runs (id, callsign, mode, stage_ids, report, nonce, created_at, visitor) VALUES (?, ?, ?, ?, '[]', ?, ?, ?)",
    id, callsign, mode, JSON.stringify(ids), token(8), Date.now(), visitor);
  return json({ id, callsign, mode, stages: ids.map((i) => meta(STAGES[i])) }, 201);
}

// Hand out the puzzle and start the clock. Asking again returns the same puzzle (same tile ids) without
// resetting the clock.
async function startStage(DB, r, S) {
  let map = r.tile_map ? JSON.parse(r.tile_map) : null;
  if (r.stage_started_at == null || !map) {
    map = {};
    for (const real of Object.keys(S.tiles)) map[token(4)] = real;
    await run(DB, "UPDATE runs SET stage_started_at = COALESCE(stage_started_at, ?), tile_map = ? WHERE id = ? AND stage_index = ? AND (stage_started_at IS NULL OR tile_map IS NULL)",
      Date.now(), JSON.stringify(map), r.id, r.stage_index);
    const now = await first(DB, "SELECT tile_map FROM runs WHERE id = ?", r.id); // whoever got there first wins
    map = JSON.parse(now.tile_map);
  }
  const tiles = Object.fromEntries(Object.entries(map).map(([rand, real]) => [rand, S.tiles[real]]));
  return json({ index: r.stage_index, ...meta(S), objective: S.objective, legacy: S.legacy, build: S.build, tiles,
    hinted: r.hint, hint: r.hint ? S.hint : null, docs: r.hint ? S.docs : null });
}

async function hint(DB, r, S) {
  if (r.stage_started_at == null) return json({ error: "Start the stage first." }, 409);
  await run(DB, "UPDATE runs SET hint = 1 WHERE id = ? AND stage_index = ?", r.id, r.stage_index);
  return json({ hint: S.hint, docs: S.docs });
}

async function launch(DB, r, S, ids, request) {
  if (r.stage_started_at == null || !r.tile_map) return json({ error: "Start the stage first." }, 409);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Send JSON." }, 400); }
  const map = JSON.parse(r.tile_map);
  const placed = body?.placed;
  const slots = slotCount(S);
  if (!Array.isArray(placed) || placed.length !== slots || new Set(placed).size !== slots ||
      !placed.every((x) => typeof x === "string" && Object.hasOwn(map, x))) {
    return json({ error: "Load every slot with a different module before launch." }, 400);
  }

  // Too soon after the puzzle arrived to be a person. Checked before the answer so a script learns nothing.
  const elapsed = Date.now() - Number(r.stage_started_at);
  const windowMs = minLaunchMs(slots);
  if (elapsed < windowMs) {
    const wait = Math.ceil((windowMs - elapsed) / 1000);
    return json({ error: "Launch window not open yet. Check your modules and try again in " + wait + "s.", retryAfter: wait }, 425);
  }

  const real = placed.map((x) => map[x]);
  const { ok, right, marks, belongs } = judge(S, real);
  if (!ok) {
    await run(DB, "UPDATE runs SET wrong = wrong + 1 WHERE id = ? AND stage_index = ?", r.id, r.stage_index);
    // Diagnostics for the slots that failed: what's wrong with each, as the reference game shows them.
    const diag = real.map((x, i) => ({ slot: i, mark: marks[i], tile: placed[i],
      why: marks[i] === "mis" ? "Good module, wrong slot. It belongs in slot " + (belongs[i] + 1) + "."
        : marks[i] === "bad" ? (S.why && S.why[x]) || "This module doesn't belong in the modern version." : "Good module, right slot." }))
      .filter((d) => d.mark !== "ok");
    return json({ ok: false, right, slots, marks, diag });
  }

  const now = Date.now();
  const secs = Math.floor((now - Number(r.stage_started_at)) / 1000);
  const hinted = r.hint, wrong = r.wrong;
  const { speed, flawless, earned } = stageScore({ secs, hint: hinted, wrong });
  const report = JSON.parse(r.report);
  report.push({ stage: S.title, release: S.release, feature: S.feature, docs: S.docs, secs, hint: hinted, wrong, earned, flawless });
  const total = r.total + earned;
  const next = r.stage_index + 1;
  const done = next >= ids.length;

  // Advance only if nobody else advanced this stage first; the nonce tells us whose update won.
  const nonce = token(8);
  await run(DB,
    "UPDATE runs SET stage_index = ?, stage_started_at = NULL, tile_map = NULL, hint = 0, wrong = 0, total = ?, report = ?, nonce = ?, finished_at = ? WHERE id = ? AND stage_index = ?",
    next, total, JSON.stringify(report), nonce, done ? now : null, r.id, r.stage_index);
  const after = await first(DB, "SELECT nonce FROM runs WHERE id = ?", r.id);
  if (after?.nonce !== nonce) return json({ error: "This stage was already launched." }, 409);

  const result = { ok: true, secs, speed, hint: hinted, wrong, earned, flawless, total, done,
    feature: S.feature, concept: S.concept, lesson: S.lesson, docs: S.docs,
    decoys: decoys(S).map((id) => ({ text: S.tiles[id], why: (S.why && S.why[id]) || "" })) };
  if (done) {
    // The leaderboard shows each callsign's best run. Place = other callsigns whose best beats this run, + 1.
    const ahead = await first(DB,
      "SELECT COUNT(DISTINCT callsign) AS n FROM runs WHERE finished_at IS NOT NULL AND callsign <> ? AND (total > ? OR (total = ? AND finished_at < ?))",
      r.callsign, total, total, now);
    const best = await first(DB,
      "SELECT MAX(total) AS best FROM runs WHERE finished_at IS NOT NULL AND callsign = ? AND id <> ?", r.callsign, r.id);
    result.place = Number(ahead?.n ?? 0) + 1;
    result.personalBest = best?.best == null || total > Number(best.best);
    result.report = report;
    result.entry = { id: r.id, callsign: r.callsign };
  }
  return json(result);
}
