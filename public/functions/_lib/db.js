// Database access for the Space's own MySQL (env.DB, D1-style API). Tables are created on first use, then
// numbered migrations bring an existing table up to date. Everything here also runs on SQLite (dev/server.mjs).

const CREATE = [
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
  ")",
  "CREATE TABLE IF NOT EXISTS schema_meta (k VARCHAR(32) PRIMARY KEY, v INT NOT NULL)"
];

// Append only. Each runs once; a change that is already there (another isolate got first) is skipped.
const MIGRATIONS = [
  "ALTER TABLE runs ADD COLUMN tile_map TEXT NULL",            // this stage's random tile ids → real ids
  "ALTER TABLE runs ADD COLUMN visitor CHAR(24) NULL",         // salted hash of the visitor's IP, for limits
  "CREATE INDEX runs_callsign_idx ON runs (callsign, finished_at, total)",
  "CREATE INDEX runs_visitor_idx ON runs (visitor, created_at)",
  "CREATE INDEX runs_created_idx ON runs (created_at)"
];
const alreadyApplied = (err) => /duplicate|already exists/i.test(String(err && err.message));

let ready = null;
export function db(env) {
  const DB = env.DB;
  ready ??= (async () => {
    for (const sql of CREATE) await DB.prepare(sql).run();
    const row = (await DB.prepare("SELECT v FROM schema_meta WHERE k = 'version'").all()).results[0];
    let version = row ? Number(row.v) : 0;
    if (!row) { try { await DB.prepare("INSERT INTO schema_meta (k, v) VALUES ('version', 0)").run(); } catch (e) { if (!alreadyApplied(e)) throw e; } }
    for (; version < MIGRATIONS.length; version++) {
      try { await DB.prepare(MIGRATIONS[version]).run(); } catch (e) { if (!alreadyApplied(e)) throw e; }
      await DB.prepare("UPDATE schema_meta SET v = ? WHERE k = 'version' AND v < ?").bind(version + 1, version + 1).run();
    }
  })().catch((err) => { ready = null; throw err; });
  return ready.then(() => DB);
}

export async function all(DB, sql, ...args) {
  const { results } = await DB.prepare(sql).bind(...args).all();
  return results;
}
export async function first(DB, sql, ...args) { return (await all(DB, sql, ...args))[0] ?? null; }
export async function run(DB, sql, ...args) { return DB.prepare(sql).bind(...args).run(); }

export const token = (bytes) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

export const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { "cache-control": "no-store", ...headers } });
