// GET /api/flight-log → { entries: [...top 50 finished runs] }. Scores come only from runs the server played through.
import { db, all, json } from "../_lib/db.js";

export async function GET(request, { env }) {
  const DB = await db(env);
  const rows = await all(DB,
    "SELECT id, callsign, mode, total, finished_at FROM runs WHERE finished_at IS NOT NULL ORDER BY total DESC, finished_at ASC LIMIT 50");
  return json({ entries: rows.map((r) => ({ id: r.id, name: r.callsign, score: Number(r.total), mode: r.mode, at: Number(r.finished_at) })) });
}
