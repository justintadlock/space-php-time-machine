// Database access for the Space's own MySQL (env.DB, D1-style API). Tables are created on first use.

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS runs (" +
  " id CHAR(32) PRIMARY KEY," +
  " callsign VARCHAR(16) NOT NULL," +
  " mode VARCHAR(8) NOT NULL," +
  " stage_ids TEXT NOT NULL," +              // JSON array of indexes into STAGES
  " stage_index INT NOT NULL DEFAULT 0," +   // stage being played; equals the stage count when finished
  " stage_started_at BIGINT NULL," +         // server time the current puzzle was handed out
  " hint TINYINT NOT NULL DEFAULT 0," +
  " wrong INT NOT NULL DEFAULT 0," +
  " total INT NOT NULL DEFAULT 0," +
  " report TEXT NOT NULL," +                 // JSON array, one entry per cleared stage
  " nonce CHAR(16) NOT NULL," +              // last state transition; guards against double-submits
  " created_at BIGINT NOT NULL," +
  " finished_at BIGINT NULL," +
  " INDEX leaderboard_idx (finished_at, total)" +
  ")"
];

let ready = null;
export function db(env) {
  const DB = env.DB;
  ready ??= (async () => { for (const sql of SCHEMA) await DB.prepare(sql).run(); })().catch((err) => { ready = null; throw err; });
  return ready.then(() => DB);
}

export async function all(DB, sql, ...args) {
  const { results } = await DB.prepare(sql).bind(...args).all();
  return results;
}
export async function first(DB, sql, ...args) { return (await all(DB, sql, ...args))[0] ?? null; }
export async function run(DB, sql, ...args) { return DB.prepare(sql).bind(...args).run(); }

export const token = (bytes) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

export const json = (data, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
