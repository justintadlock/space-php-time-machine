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

// Does the placed list of tile ids solve the stage? Returns how many slots are right as well.
export function check(stage, placed) {
  if (stage.orderless) {
    const ans = new Set(stage.answers[0]);
    const right = new Set(placed.filter((x) => ans.has(x))).size;
    return { ok: right === ans.size && placed.length === ans.size, right };
  }
  const right = Math.max(...stage.answers.map((a) => a.filter((x, i) => placed[i] === x).length));
  const ok = stage.answers.some((a) => a.length === placed.length && a.every((x, i) => placed[i] === x));
  return { ok, right };
}
