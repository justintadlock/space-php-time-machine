// GET /api/flight-log → { entries: [...top 50] }: each callsign's best finished run, so one crew can't fill the
// board with repeats. Scores come only from runs the server played through.
import { db, all, json } from "../_lib/db.js";

export async function GET(request, { env }) {
  const DB = await db(env);
  const rows = await all(DB,
    "SELECT r.id, r.callsign, r.mode, r.total, r.finished_at FROM runs r" +
    " WHERE r.finished_at IS NOT NULL AND NOT EXISTS (" +
    "  SELECT 1 FROM runs b WHERE b.callsign = r.callsign AND b.finished_at IS NOT NULL" +
    "  AND (b.total > r.total OR (b.total = r.total AND b.finished_at < r.finished_at)))" +
    " ORDER BY r.total DESC, r.finished_at ASC LIMIT 50");
  return json({ entries: rows.map((r) => ({ id: r.id, name: r.callsign, score: Number(r.total), mode: r.mode, at: Number(r.finished_at) })) });
}
