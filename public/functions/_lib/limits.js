// Limits on starting runs, so nobody can farm scores or flood the database.

export const PER_VISITOR_PER_HOUR = 30;  // a person replaying a lot still fits; a farming script doesn't
export const SITE_PER_HOUR = 2000;       // backstop if visitors can't be told apart
const HOUR = 60 * 60 * 1000;

// Which request header carries the visitor's address isn't documented for Spacefast Functions, so try the
// usual ones in order and log which one answered (once per isolate; never the address itself).
const IP_HEADERS = ["cf-connecting-ip", "true-client-ip", "x-real-ip", "x-forwarded-for"];
let logged = false;

// A salted hash of the visitor's IP, or null when none is visible. The raw IP is never stored.
export async function visitorId(request, env) {
  let ip = null, source = "none";
  for (const h of IP_HEADERS) {
    const v = request.headers.get(h);
    if (v) { ip = v.split(",")[0].trim(); source = h; break; }
  }
  if (!logged) {
    logged = true;
    const xff = request.headers.get("x-forwarded-for");
    console.log(JSON.stringify({ event: "visitor-ip-source", source, xffHops: xff ? xff.split(",").length : 0, present: IP_HEADERS.filter((h) => request.headers.has(h)) }));
  }
  if (!ip) return null;
  const salt = env.VISITOR_SALT || "php-time-machine";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + "|" + ip));
  return [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// null if this visitor may start a run, otherwise { error, retryAfter } in seconds.
export async function checkStartLimit(DB, first, visitor) {
  const since = Date.now() - HOUR;
  if (visitor) {
    const mine = await first(DB, "SELECT COUNT(*) AS n, MIN(created_at) AS oldest FROM runs WHERE visitor = ? AND created_at > ?", visitor, since);
    if (Number(mine?.n ?? 0) >= PER_VISITOR_PER_HOUR) {
      const retryAfter = Math.max(60, Math.ceil((Number(mine.oldest) + HOUR - Date.now()) / 1000));
      return { error: "You've flown " + PER_VISITOR_PER_HOUR + " missions this hour. Mission control needs a break: try again in " + Math.ceil(retryAfter / 60) + " min.", retryAfter };
    }
  }
  const site = await first(DB, "SELECT COUNT(*) AS n FROM runs WHERE created_at > ?", since);
  if (Number(site?.n ?? 0) >= SITE_PER_HOUR) return { error: "Mission control is very busy right now. Try again in a few minutes.", retryAfter: 300 };
  return null;
}
