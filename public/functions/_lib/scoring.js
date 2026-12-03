// Scoring rules. The server is the only place a score is calculated.

export const MAX_PER_STAGE = 225; // (100 + 50 speed) × 1.5 flawless

// Launch window: the earliest a crew can launch after the puzzle is handed out. A person has to read the
// legacy code, pick the modules and hit launch; anything faster is a script. Measured on the server clock.
export const minLaunchMs = (slots) => 1500 + 700 * slots;

export function stageScore({ secs, hint, wrong }) {
  const speed = Math.max(0, 50 - Math.max(0, secs - 10));
  const flawless = !hint && wrong === 0;
  const earned = Math.max(25, Math.round((100 + speed - (hint ? 20 : 0) - wrong * 10) * (flawless ? 1.5 : 1)));
  return { speed, flawless, earned };
}

// Judge a launch, as the reference game's launch() does. placed = real tile ids, one per slot.
// marks[i]: "ok" (right module, right slot), "mis" (right module, wrong slot), "bad" (faulty module).
// belongs[i]: for a "mis" module, the 0-based slot it belongs in; otherwise -1.
export function judge(stage, placed) {
  const good = new Set(stage.answers.flat());
  let marks, belongs = placed.map(() => -1);
  if (stage.orderless) {
    marks = placed.map((x) => (good.has(x) ? "ok" : "bad"));
  } else {
    const hits = (a) => a.filter((x, i) => placed[i] === x).length;
    const best = stage.answers.reduce((b, a) => (hits(a) > hits(b) ? a : b));
    marks = placed.map((x, i) => (x === best[i] ? "ok" : good.has(x) ? "mis" : "bad"));
    belongs = placed.map((x, i) => (marks[i] === "mis" ? best.indexOf(x) : -1));
  }
  const ok = marks.every((m) => m === "ok") && (!stage.orderless || new Set(placed).size === stage.answers[0].length);
  return { ok, marks, belongs, right: marks.filter((m) => m === "ok").length };
}
