// Local stand-in for Spacefast, since `sf dev` doesn't run Functions.
//   node dev/server.mjs [port]      (Node 22.5+; uses the built-in node:sqlite)
//
// Serves public/ as static files (except public/functions/, which Spacefast never serves) and routes
// /api/* to the Functions file router in public/functions/, with env.DB backed by an in-memory SQLite
// database that speaks the same D1-style API. Data resets when the server stops.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public");
const fnRoot = path.join(root, "functions");
const port = Number(process.argv[2] || 8765);

// --- env.DB: translate the few MySQL-only bits of our schema to SQLite ---
const sql = new DatabaseSync(":memory:");
const toSqlite = (q) => q
  .replace(/,\s*INDEX \w+ \([^)]*\)/g, "")
  .replace(/\bTINYINT\b/g, "INTEGER");
const DB = {
  prepare(q) {
    let args = [];
    const stmt = {
      bind(...a) { args = a; return stmt; },
      async run() { const r = sql.prepare(toSqlite(q)).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
      async all() { return { results: sql.prepare(toSqlite(q)).all(...args), success: true }; },
      async first() { return sql.prepare(toSqlite(q)).get(...args) ?? null; }
    };
    return stmt;
  }
};

// --- Functions file router: functions/a/b.js → /a/b, [name] → param, [...rest] → catch-all ---
function routes(dir, prefix = "") {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith("_") || ent.name.startsWith(".")) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) { out.push(...routes(full, prefix + "/" + ent.name)); continue; }
    if (!/\.m?js$/.test(ent.name)) continue;
    const base = ent.name.replace(/\.m?js$/, "");
    const rest = base.match(/^\[\.\.\.(\w+)\]$/), param = base.match(/^\[(\w+)\]$/);
    const at = base === "index" ? prefix || "/" : prefix + "/" + base;
    out.push({ file: full, prefix, kind: rest ? "rest" : param ? "param" : "exact", at, name: (rest || param || [])[1] });
  }
  return out;
}
function match(pathname) {
  for (const r of routes(fnRoot)) {
    if (r.kind === "exact" && pathname === r.at) return { r, params: {} };
    if (r.kind === "param" && pathname.startsWith(r.prefix + "/")) {
      const v = pathname.slice(r.prefix.length + 1);
      if (v && !v.includes("/")) return { r, params: { [r.name]: decodeURIComponent(v) } };
    }
    if (r.kind === "rest" && (pathname === r.prefix || pathname.startsWith(r.prefix + "/"))) {
      const v = pathname.slice(r.prefix.length + 1);
      return { r, params: { [r.name]: v, splat: v } };
    }
  }
  return null;
}

const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    const m = match(url.pathname);
    if (m) {
      const mod = await import(pathToFileURL(m.r.file).href + "?t=" + fs.statSync(m.r.file).mtimeMs);
      const handler = mod[req.method] || mod.default;
      if (!handler) { res.writeHead(405); return res.end(); }
      const chunks = []; for await (const c of req) chunks.push(c);
      const body = ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks);
      const headers = { ...req.headers };
      headers["x-forwarded-for"] ??= req.socket.remoteAddress; // like an edge proxy, so visitor limits work locally
      const r = await handler(new Request(url, { method: req.method, headers, body }), { params: m.params, env: { DB }, ctx: {} });
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    let file = path.join(root, decodeURIComponent(url.pathname));
    if (file.endsWith(path.sep)) file = path.join(file, "index.html");
    if (!file.startsWith(root + path.sep) || file.startsWith(fnRoot + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { "content-type": "text/plain" }); return res.end("Not found");
    }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  } catch (err) {
    console.error(err);
    res.writeHead(500, { "content-type": "text/plain" }); res.end("Server error: " + err.message);
  }
}).listen(port, "127.0.0.1", () => console.log("PHP Time Machine dev server → http://127.0.0.1:" + port + "/"));
