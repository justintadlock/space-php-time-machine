import { Api } from "./api.js";
import { Sound } from "./sound.js";
import { esc, hl } from "./highlight.js";

// ---------- State ----------
// The server (public/functions/api/) owns each run: it picks the stages, hands out puzzles, times them,
// checks launches and keeps the score. This file only draws the console and reports what the player loads.
const $ = (id) => document.getElementById(id);
let ERAS = [];
let run, st, timer;
const slotCount = (S) => S.build.filter((l) => l.includes("@")).length;
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fmt = (n) => Number(n).toLocaleString("en-US");
const fmtTime = (s) => (s >= 60 ? Math.floor(s / 60) + "m " : "") + (s % 60) + "s";

const MARK = { ok: "GOOD", mis: "WRONG SLOT", bad: "FAULTY" };
const docLinks = (docs) => (docs || []).map((d) => '<a class="doc" href="' + esc(d[1]) + '" target="_blank" rel="noopener">' + esc(d[0]) + ' <small>php.net ↗</small></a>').join("");

function show(id) { for (const s of document.querySelectorAll(".screen")) s.hidden = s.id !== id; window.scrollTo(0, 0); }

async function newRun(callsign, mode) {
  const r = await Api.newRun(callsign, mode);
  run = { id: r.id, callsign: r.callsign, mode: r.mode, stages: r.stages, total: 0, stage: 0, result: null };
}
// Show the stage header; the puzzle itself arrives from loadStage(), which also starts the server's clock.
function startStage(i) {
  run.stage = i;
  st = { tray: [], placed: [], marks: [], hint: false, wrong: 0, start: Infinity, stopped: null, cleared: false, pop: -1, wasArmed: false, busy: false, loading: true, failed: false };
  $("play").hidden = false; $("result").hidden = true; $("ground").hidden = true; $("msg").textContent = ""; $("diag").hidden = true; $("r-decode").open = false;
  render();
}
async function loadStage() {
  const i = run.stage;
  st.failed = false; $("msg").textContent = "";
  try {
    const P = await Api.stage(run.id);
    if (run.stage !== i) return;
    run.stages[i] = { ...run.stages[i], ...P };
    st.tray = shuffle(Object.keys(P.tiles));
    st.placed = Array(slotCount(P)).fill(null);
    st.marks = Array(slotCount(P)).fill(null);
    if (P.hinted) { st.hint = true; $("ground-text").textContent = P.hint; $("ground-docs").innerHTML = docLinks(P.docs); $("ground").hidden = false; }
    st.loading = false; st.start = Date.now();
  } catch (e) {
    st.failed = true; $("msg").textContent = e.message + " Press LAUNCH to retry.";
  }
  render();
}

function clockText() {
  if (!isFinite(st.start)) return "T+00:00";
  const secs = Math.floor(((st.stopped || Date.now()) - st.start) / 1000);
  return "T+" + String(Math.floor(secs / 60)).padStart(2, "0") + ":" + String(secs % 60).padStart(2, "0");
}

function renderPath() {
  const groups = ERAS.map((label, e) => ({ label, idx: run.stages.map((s, i) => (s.era === e ? i : -1)).filter((i) => i >= 0) })).filter((g) => g.idx.length);
  const state = (i) => (i < run.stage || (i === run.stage && st.cleared) ? "done" : i === run.stage ? "now" : "");
  const path = $("path");
  path.style.gridTemplateColumns = groups.map((g) => g.idx.length + "fr").join(" ");
  path.innerHTML = groups.map((g) => {
    const states = g.idx.map(state);
    const segCls = states.every((s) => s === "done") ? "done" : states.includes("now") ? "now" : "";
    const pips = g.idx.map((i, k) => '<span class="pip ' + states[k] + '" title="Stage ' + (i + 1) + ": " + esc(run.stages[i].title) + '"></span>').join("");
    return '<li class="seg ' + segCls + '"><span class="seg-top">' + esc(g.label.split(" / ").pop()) + '</span><span class="pips">' + pips + "</span></li>";
  }).join("");
  const S = run.stages[run.stage];
  const inEra = groups.find((g) => g.idx.includes(run.stage));
  $("path-left").textContent = run.mode === "tour"
    ? "Release " + S.release.replace("PHP ", "") + " · stage " + (inEra.idx.indexOf(run.stage) + 1) + " of " + inEra.idx.length
    : "One stage per release · different every flight";
  $("path-right").textContent = (run.stage + 1) + " / " + run.stages.length;
}

function render() {
  const S = run.stages[run.stage];
  $("g-stage").textContent = "Stage " + (run.stage + 1) + " of " + run.stages.length;
  $("g-title").textContent = S.title;
  $("g-release").textContent = S.release;
  $("g-feature").textContent = st.cleared ? "Unlocked: " + S.feature : "";
  $("g-fuel").textContent = fmt(run.total);
  $("g-clock").textContent = clockText();
  $("fc-label").textContent = "Flight computer · target " + S.release.replace("PHP ", "PHP ");
  renderPath();
  $("g-brief").textContent = S.objective || "";
  if (st.loading) {
    $("legacy").innerHTML = '<div class="ln"><span class="lc"><span class="m">// receiving telemetry…</span></span></div>';
    $("build").innerHTML = '<div class="ln"><span class="lc"><span class="m">// awaiting puzzle from mission control…</span></span></div>';
    $("tiles").innerHTML = ""; $("loaded").textContent = "";
    $("launch").classList.remove("armed"); $("status").classList.remove("armed");
    $("status-text").textContent = st.failed ? "No signal · press launch to retry" : "Receiving modules";
    return;
  }
  $("legacy").innerHTML = S.legacy.map((l) => '<div class="ln"><span class="lc">' + (hl(l) || " ") + "</span></div>").join("");
  let k = 0;
  const firstEmpty = st.placed.indexOf(null);
  $("build").innerHTML = S.build.map((l) => {
    if (!l.includes("@")) return '<div class="ln"><span class="lc">' + (hl(l) || " ") + "</span></div>";
    const i = k++, id = st.placed[i], parts = l.split("@");
    const inner = id
      ? '<button type="button" class="slot full' + (i === st.pop ? " pop" : "") + (st.marks[i] ? " " + st.marks[i] : "") + '" data-slot="' + i + '" aria-label="Unload module ' + (i + 1) + (st.marks[i] ? ", marked " + MARK[st.marks[i]] : "") + '">' + hl(S.tiles[id]) + (st.marks[i] ? '<span class="mark">' + MARK[st.marks[i]] + "</span>" : "") + "</button>"
      : '<span class="slot empty' + (i === firstEmpty ? " next" : "") + '">AWAITING MODULE ' + (i + 1) + "</span>";
    return '<div class="slotline"><span class="lc">' + hl(parts[0]) + "</span>" + inner + '<span class="lc">' + hl(parts[1] || "") + "</span></div>";
  }).join("");
  st.pop = -1;
  const filled = st.placed.filter(Boolean).length, total = st.placed.length, armed = filled === total;
  $("loaded").textContent = filled + " / " + total + " loaded";
  const used = new Set(st.placed.filter(Boolean));
  let n = 0;
  $("tiles").innerHTML = st.tray.filter((id) => !used.has(id)).map((id) =>
    '<button type="button" class="tile" data-tile="' + id + '">' + (++n <= 9 ? "<kbd>" + n + "</kbd>" : "") + "<span>" + hl(S.tiles[id]) + "</span></button>").join("");
  $("hint-btn").hidden = st.hint;
  $("launch").classList.toggle("armed", armed);
  $("status").classList.toggle("armed", armed);
  $("status-text").textContent = armed ? "Armed · ready for launch" : "Load " + (total - filled) + " more module" + (total - filled === 1 ? "" : "s");
  if (armed && !st.wasArmed && !st.cleared) Sound.armed();
  st.wasArmed = armed;
}

function place(id) { if (st.cleared || !isFinite(st.start)) return; const i = st.placed.indexOf(null); if (i < 0) return; st.placed[i] = id; st.marks[i] = null; st.pop = i; $("msg").textContent = ""; Sound.load(); render(); }
function unplace(i) { if (st.cleared || !st.placed[i]) return; st.placed[i] = null; st.marks[i] = null; $("msg").textContent = ""; Sound.unload(); render(); }
function unplaceLast() { for (let i = st.placed.length - 1; i >= 0; i--) if (st.placed[i]) return unplace(i); }
async function useHint() {
  if (st.hint || st.cleared || st.busy || !isFinite(st.start)) return;
  st.busy = true;
  try {
    const { hint, docs } = await Api.hint(run.id);
    st.hint = true; $("ground-text").textContent = hint; $("ground-docs").innerHTML = docLinks(docs); $("ground").hidden = false; Sound.hint(); render();
  } catch (e) { $("msg").textContent = e.message; }
  finally { st.busy = false; }
}

async function launch() {
  if (st.loading) { if (st.failed && !st.busy) { st.busy = true; await loadStage(); st.busy = false; } return; }
  if (st.cleared || st.busy || !isFinite(st.start)) return;
  const S = run.stages[run.stage], p = st.placed;
  if (p.includes(null)) { $("msg").textContent = "Not armed: load every slot before launch."; Sound.click(); return; }
  const fc = $("fc");
  let res;
  st.busy = true;
  try { res = await Api.launch(run.id, p); }
  catch (e) { $("msg").textContent = e.message; Sound.click(); return; }
  finally { st.busy = false; }
  if (!res.ok) {
    st.wrong++;
    st.marks = res.marks;
    $("msg").textContent = "Launch aborted (−10). " + res.right + " of " + p.length + " modules check out. Diagnostics below; fix the marked slots and launch again.";
    $("diag").innerHTML = res.diag.map((d) =>
      '<li class="' + d.mark + '"><b>SLOT ' + (d.slot + 1) + " · " + MARK[d.mark] + "</b><span><code>" + hl(S.tiles[d.tile]) + '</code><span class="why">' + esc(d.why) + "</span></span></li>").join("");
    $("diag").hidden = false;
    render();
    fc.classList.remove("shake"); void fc.offsetWidth; fc.classList.add("shake");
    Sound.abort();
    return;
  }
  st.cleared = true; st.stopped = Date.now();
  const { secs, speed, flawless, earned } = res;
  st.hint = res.hint; st.wrong = res.wrong;
  run.total = res.total;
  if (res.done) run.result = res;
  Object.assign(S, { feature: res.feature, concept: res.concept, lesson: res.lesson, docs: res.docs });
  const rows = [["Stage cleared", "+100"], ["Speed bonus (" + secs + "s)", "+" + speed]];
  if (st.hint) rows.push(["Ground support", "−20"]);
  if (st.wrong) rows.push(["Aborts ×" + st.wrong, "−" + st.wrong * 10]);
  if (flawless) rows.push(["Flawless", "×1.5"]);
  rows.push(["Fuel earned", fmt(earned)]);
  $("r-bd").innerHTML = rows.map((r, i) => '<div class="bd' + (i === rows.length - 1 ? " total" : "") + '"><span>' + r[0] + '</span><span class="ok">' + r[1] + "</span></div>").join("");
  $("r-title").textContent = "Liftoff · +" + earned + " fuel";
  $("r-concept").textContent = S.concept;
  $("r-lesson").textContent = S.lesson;
  $("r-docs").innerHTML = docLinks(S.docs);
  $("r-decode").hidden = !res.decoys.length;
  $("r-decode-list").innerHTML = res.decoys.map((d) => "<li><code>" + hl(d.text) + "</code><span>" + esc(d.why) + "</span></li>").join("");
  $("diag").hidden = true; st.marks = st.marks.map(() => null);
  $("r-flawless").hidden = !flawless;
  $("next").textContent = run.stage + 1 < run.stages.length ? "NEXT STAGE →" : "COMPLETE MISSION →";
  $("play").hidden = true;
  const r = $("result"); r.hidden = false;
  const rocket = r.querySelector(".rocket"); rocket.style.animation = "none"; void rocket.offsetWidth; rocket.style.animation = "";
  fc.classList.remove("flash"); void fc.offsetWidth; fc.classList.add("flash");
  Sound.liftoff();
  render();
  $("next").focus({ preventScroll: true });
  r.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function rankFor(ratio) {
  if (ratio >= 0.9) return ["FLIGHT DIRECTOR", "Near-perfect flight. You'd pass a PHP 8.6 code review in your sleep."];
  if (ratio >= 0.75) return ["COMMANDER", "Steady hands. A couple of features to revisit and you're running the show."];
  if (ratio >= 0.5) return ["PILOT", "You made it to 2026. The lessons on each stage are worth a second read."];
  return ["CADET", "Every crew starts somewhere. Fly again, the stages shuffle each time."];
}

async function debrief() {
  clearInterval(timer);
  const res = run.result, report = res.report;
  const n = report.length;
  const flawless = report.filter((r) => r.flawless).length;
  const secs = report.reduce((a, r) => a + r.secs, 0);
  const [rank, note] = rankFor(run.total / (n * 225));
  $("d-crew").textContent = "Mission complete · crew " + run.callsign + " · " + (run.mode === "tour" ? "Grand tour" : "Standard mission");
  $("d-rank").textContent = rank;
  $("d-rank-note").textContent = note;
  $("d-fuel").textContent = fmt(run.total);
  $("d-flawless").textContent = flawless + " / " + n;
  $("d-time").textContent = fmtTime(secs);
  $("d-table").innerHTML = report.map((r, i) =>
    "<tr><td>" + (i + 1) + " · " + esc(r.stage) + '<span class="rel">' + esc(r.release) + "</span></td><td>" + esc(r.feature) + '</td><td class="num">' + r.secs + "s</td><td>" + (r.hint ? '<span class="warn">yes</span>' : "—") + '</td><td class="num">' + (r.wrong ? '<span class="warn">' + r.wrong + "</span>" : "0") + '</td><td class="num' + (r.flawless ? " ok" : "") + '">' + r.earned + "</td><td>" + (r.docs && r.docs[0] ? '<a class="doc" href="' + esc(r.docs[0][1]) + '" target="_blank" rel="noopener">' + esc(r.docs[0][0]) + " ↗</a>" : "") + "</td></tr>").join("");
  $("d-place").textContent = "#" + res.place;
  try { renderLog($("log-debrief"), await Api.flightLog(), res.entry.callsign); }
  catch (e) { $("log-debrief").innerHTML = '<span class="empty-log">' + esc(e.message) + "</span>"; }
  show("debrief");
  Sound.complete();
}

function renderLog(el, all, mine) {
  if (!all.length) { el.innerHTML = '<span class="empty-log">No crews logged yet. Be the first.</span>'; return; }
  el.innerHTML = all.slice(0, 8).map((e, i) =>
    '<div class="' + (mine && e.name === mine ? "me" : "") + '"><span><span class="rk">' + (i + 1) + "</span>" + esc(e.name) + (e.mode === "tour" ? ' <span class="chip" style="padding:1px 7px;font-size:10px">TOUR</span>' : "") + '</span><span style="color:var(--orange)">' + fmt(e.score) + "</span></div>").join("");
}

function countdown(done) {
  const c = $("count"), n = $("count-n"), sub = $("count-sub");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
  let i = 3; c.hidden = false; n.textContent = i; sub.textContent = "T-MINUS"; Sound.tick();
  const t = setInterval(() => {
    i--;
    if (i > 0) { n.textContent = i; Sound.tick(); }
    else if (i === 0) { n.textContent = "GO"; sub.textContent = "IGNITION"; Sound.ignition(); }
    else { clearInterval(t); c.hidden = true; done(); }
  }, 700);
}

let starting = false;
async function begin() {
  if (starting) return;
  Sound.unlock();
  const name = ($("callsign").value.trim() || "ANON CREW").toUpperCase().slice(0, 16);
  try { localStorage.setItem("ptm-callsign", name); } catch (err) {}
  const mode = (document.querySelector("input[name=mode]:checked") || {}).value || "standard";
  starting = true; $("begin-msg").textContent = ""; $("begin").disabled = true; $("again").disabled = true;
  try {
    if (!ERAS.length) await loadMission();
    await newRun(name, mode);
  } catch (e) {
    $("begin-msg").textContent = e.message;
    if (!$("debrief").hidden) $("log-debrief").innerHTML = '<span class="empty-log">' + esc(e.message) + "</span>";
    return;
  } finally { starting = false; $("begin").disabled = false; $("again").disabled = false; }
  show("game"); startStage(0);
  countdown(() => loadStage());
  clearInterval(timer);
  timer = setInterval(() => { if (st && !st.cleared && isFinite(st.start)) $("g-clock").textContent = clockText(); }, 1000);
}

async function toBriefing() { show("briefing"); await refreshLog(); }
async function refreshLog() {
  try { renderLog($("log-brief"), await Api.flightLog()); }
  catch (e) { $("log-brief").innerHTML = '<span class="empty-log">' + esc(e.message) + "</span>"; }
}
async function loadMission() {
  const m = await Api.mission();
  ERAS = m.eras;
  $("m-std").textContent = ERAS.length + " stages, one random pick per release. Different every flight.";
  $("m-tour").textContent = "All " + m.stageCount + " stages, PHP 7.0 through 8.6.";
}

function drawScene() {
  // deterministic star field + launch pad, drawn once
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let stars = "";
  for (let i = 0; i < 70; i++) { const x = rnd() * 480, y = rnd() * 300, r = rnd() * 1.4 + 0.3; stars += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r.toFixed(2) + '" fill="#fff" opacity="' + (0.3 + rnd() * 0.6).toFixed(2) + '"/>'; }
  let truss = "";
  for (let y = 150; y < 380; y += 22) truss += '<path d="M318 ' + y + "l26 22M344 " + y + 'l-26 22" stroke="#3F4A52" stroke-width="2"/>';
  $("scene").innerHTML =
    '<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070B16"/><stop offset=".65" stop-color="#14203A"/><stop offset="1" stop-color="#3A2A2A"/></linearGradient>' +
    '<radialGradient id="glow" cx=".5" cy="1" r=".6"><stop offset="0" stop-color="#FF8A1F" stop-opacity=".55"/><stop offset="1" stop-color="#FF8A1F" stop-opacity="0"/></radialGradient>' +
    '<linearGradient id="hull" x1="0" x2="1"><stop offset="0" stop-color="#F4EFE2"/><stop offset=".6" stop-color="#DCD5C4"/><stop offset="1" stop-color="#A9A291"/></linearGradient></defs>' +
    '<rect width="480" height="440" fill="url(#sky)"/>' + stars +
    '<circle cx="390" cy="70" r="26" fill="#E9E4D6" opacity=".9"/><circle cx="400" cy="62" r="24" fill="#0B1220" opacity=".95"/>' +
    '<ellipse cx="240" cy="440" rx="300" ry="120" fill="url(#glow)"/>' +
    '<path d="M0 392 Q120 370 240 384 T480 380 V440 H0z" fill="#121820"/>' +
    '<rect x="314" y="140" width="34" height="250" fill="none" stroke="#56636D" stroke-width="3"/>' + truss +
    '<path d="M314 200h-38M314 280h-30" stroke="#56636D" stroke-width="4"/><circle cx="331" cy="134" r="5" fill="#FF3B2F"/>' +
    '<g transform="translate(206 120)"><path d="M34 0C58 30 66 90 66 170H2C2 90 10 30 34 0z" fill="url(#hull)"/>' +
    '<path d="M34 0C48 26 56 70 58 120" stroke="#fff" stroke-width="2" fill="none" opacity=".5"/>' +
    '<rect x="2" y="96" width="64" height="16" fill="#202224"/><text x="34" y="108.5" text-anchor="middle" font-family="Oswald,sans-serif" font-size="11" letter-spacing="2" fill="#FF8A1F">PHP 8.6</text>' +
    '<circle cx="34" cy="60" r="11" fill="#08120D" stroke="#4CD38A" stroke-width="3"/><circle cx="30" cy="56" r="3" fill="#4CD38A" opacity=".6"/>' +
    '<path d="M2 130 L-22 190 L2 176zM66 130 L90 190 L66 176z" fill="#C8321E"/><path d="M14 170h40l-6 22H20z" fill="#3A3E41"/></g>' +
    '<path d="M150 392 h180 v10 H150z" fill="#2E3133"/>' +
    '<path d="M0 402 H480" stroke="#FF8A1F" stroke-opacity=".25"/>';
}

// ---------- Events ----------
$("callsign").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); begin(); } });
$("begin").addEventListener("click", begin);
$("tiles").addEventListener("click", (e) => { const b = e.target.closest("[data-tile]"); if (b) place(b.dataset.tile); });
$("build").addEventListener("click", (e) => { const b = e.target.closest("[data-slot]"); if (b) unplace(+b.dataset.slot); });
$("hint-btn").addEventListener("click", useHint);
$("launch").addEventListener("click", launch);
$("next").addEventListener("click", () => { Sound.click(); if (!run.result) { startStage(run.stage + 1); loadStage(); } else debrief(); });
$("again").addEventListener("click", () => { Sound.click(); begin(); });
$("brief-btn").addEventListener("click", () => { Sound.click(); toBriefing(); });
for (const r of document.querySelectorAll("input[name=mode]")) r.addEventListener("change", () => { Sound.unlock(); Sound.click(); });
function syncMute() {
  const m = Sound.muted;
  $("mute").setAttribute("aria-pressed", String(m));
  $("mute").setAttribute("aria-label", m ? "Sound off. Press to turn sound on." : "Sound on. Press to mute.");
  $("mute-label").textContent = m ? "SOUND OFF" : "SOUND ON";
  $("wave").toggleAttribute("hidden", m); $("cross").toggleAttribute("hidden", !m);
}
$("mute").addEventListener("click", () => { Sound.setMuted(!Sound.muted); syncMute(); Sound.unlock(); Sound.click(); });
document.addEventListener("keydown", (e) => {
  if ($("game").hidden || !st || !isFinite(st.start) || e.target.tagName === "INPUT") return;
  if (st.cleared) { if (e.key === "Enter" && document.activeElement !== $("next")) { e.preventDefault(); $("next").click(); } return; }
  if (/^[1-9]$/.test(e.key)) { const b = $("tiles").querySelectorAll("[data-tile]")[+e.key - 1]; if (b) place(b.dataset.tile); }
  else if (e.key === "Backspace") { e.preventDefault(); unplaceLast(); }
  else if (e.key === "h" || e.key === "H") useHint();
  else if (e.key === "Enter" && !(document.activeElement && document.activeElement.tagName === "BUTTON")) { e.preventDefault(); launch(); }
});

// ---------- Boot ----------
(async () => {
  try { const saved = localStorage.getItem("ptm-callsign"); if (saved) $("callsign").value = saved; } catch (e) {}
  drawScene(); syncMute();
  try { await loadMission(); } catch (e) { $("begin-msg").textContent = e.message; }
  await refreshLog();
})();
