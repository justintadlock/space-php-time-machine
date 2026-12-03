# Departures from the reference game

`.claude/reference/php-time-machine/` is the design source: Justin's prototype (`index.html`, a single-file
game) plus its icons, manifest and social image. He keeps replacing it.
The shipped game in `public/` is built from it, but departs from it on purpose in the ways listed here.
When a new version arrives, port its changes into `public/` **without undoing anything below**, then
update this file.

Last synced reference: `.claude/reference/php-time-machine/index.html` (sha256 `32000b8dc78c7ba0…`) and its assets, 2026-12-03.

## How to sync a new version

1. Diff the new `index.html` against the last synced one: the working copy against
   `git show HEAD:.claude/reference/php-time-machine/index.html` (or an earlier commit if Justin already
   committed the new one; the hash above says which version was synced). Compare the asset files too.
2. Map each change to its home in `public/` (table below) and port it. Anything touching stages,
   scoring, timing, hints, the flight log or the game flow must go through the server, never back into
   the browser.
3. Copy changed assets into `public/` (same names, site root). Update the hash and date above, and add or
   adjust any departures below.
4. Test with `node dev/server.mjs` (restart after editing `public/functions/_lib/`), playing the game in
   a browser and probing the API. Leave changes uncommitted for Justin to review.

## Where the reference's pieces live

| In the reference | In the project |
| --- | --- |
| `<style>` | `public/css/style.css` |
| `<head>` tags and markup inside `<body>` | `public/index.html` |
| Icons, `site.webmanifest`, `og-image.png` | `public/` root, unchanged |
| `ERAS`, `STAGES` (answers, hints, lessons) | `public/functions/_lib/stages.js` (server only) |
| `META`, `OBJECTIVES` (concepts, why each faulty tile fails, php.net docs, objectives) | appended to `public/functions/_lib/stages.js`, verbatim (server only) |
| Judging in `launch()` (marks: ok / mis / bad, `bestFor`) | `public/functions/_lib/scoring.js` (`judge`) |
| Scoring maths in `launch()` | `public/functions/_lib/scoring.js` (`stageScore`) |
| `FlightLog` | `public/functions/api/flight-log.js` + `runs` table; browser side in `public/js/api.js` |
| `Sound` | `public/js/sound.js` |
| `KW`, `TYPES`, `RX`, `esc`, `hl` | `public/js/highlight.js` |
| State, render, events, boot | `public/js/game.js` |

## Departures

### Structure
- **D1. Split into files.** One HTML file became HTML, CSS and ES modules under `public/`. Spacefast
  publishes only `public/`; `.claude/`, `dev/` and `.idea/` never ship.

### Server-owned game (no fake scores)
- **D2. Stage data is server-only.** `STAGES`/`ERAS` live in `public/functions/_lib/stages.js`, bundled into
  the Function and never served. The browser gets stage titles up front and each puzzle (legacy code,
  build lines, tiles, objective) only when that stage starts. The teaching content is released at the
  same moments the reference shows it, by the server:
  - feature name: hidden while playing, sent with a correct launch (the reference also hides it until
    "Unlocked"); stage lists from `POST /api/runs` carry only title, release and era;
  - hint and its php.net links: from `POST /api/runs/:id/hint`;
  - abort diagnostics: a wrong launch returns `marks` per slot and `diag` (why each faulty module fails,
    or which slot a misplaced one belongs in), computed by `judge()`;
  - concept, lesson, php.net links, and the faulty modules with why they fail: with a correct launch;
  - debrief "Learn more" links: in the server's stage report (`docs`).
  The browser never holds answers.
- **D3. The server runs every mission.** `POST /api/runs` picks the stages (standard: one random stage per
  era; tour: all) and stores the run in MySQL (`runs` table, `public/functions/_lib/db.js`). The browser
  has no `newRun` stage picking of its own.
- **D4. The server times each stage.** The clock starts when `POST /api/runs/:id/stage` hands out the
  puzzle; the on-screen mission clock is display only. On a new mission the puzzle is fetched after the
  3-2-1 countdown, so the board shows "receiving telemetry…" during it.
- **D5. The server judges launches and scores.** The browser sends only `placed` tile ids; the server
  validates them, judges them with the reference's `launch()` logic (checked identical on every possible
  arrangement of every stage), counts aborts and hints, and computes fuel with the reference's
  formula. Any change to scoring in the reference must be made in `scoring.js`.
- **D6. Launch window.** A launch sooner than `minLaunchMs(slots)` = 1.5 s + 0.7 s per slot after the
  puzzle arrived is refused with 425 before the answer is checked. Not counted as an abort. Not in the
  reference.
- **D7. One launch per stage.** Advancing a stage is guarded by a nonce, so replayed or simultaneous
  launches score once.
- **D8. Shared leaderboard from finished runs.** The reference's `localStorage` flight log is gone. The
  leaderboard (`GET /api/flight-log`) lists only runs the server played to the end (see D11 for
  which ones). The note under it reads "Every score is flown and checked by mission control." instead of
  "Saved in this browser." The debrief place (`#d-place`) comes from the server.
- **D9. No offline play.** Without the API the game can't start; the briefing shows the error in
  `#begin-msg` (a new element under the Begin button) and the leaderboard shows it too. Locally, use
  `node dev/server.mjs`, which runs the Functions against in-memory SQLite.
- **D10. Random tile ids.** Each run gets fresh random ids for each stage's tiles (`tile_map` column); the
  reference's fixed ids (`s`, `r`, `a`…) exist only on the server. A script can't replay "stage 1 = s, r".
  The browser treats ids as opaque, as the reference already does.
- **D11. Best run per callsign.** The leaderboard shows each callsign's best finished run, not every run, and
  the debrief place counts other callsigns' bests. The player's row is highlighted by callsign, not run id.
- **D12. Start limits.** `public/functions/_lib/limits.js`: 30 new runs per visitor per hour (visitor =
  salted hash of the IP; the raw IP is never stored) and 2,000 per hour site-wide. Over the limit,
  `POST /api/runs` answers 429 and the briefing shows the message. Unfinished runs expire after a day.
- **D13. Callsign filter.** `public/functions/_lib/callsign.js` keeps only A–Z, 0–9, space, `.`, `-`, `_`
  (accents dropped, 16 max) and refuses abusive names, including l33t and spaced-out spellings, with
  "That callsign isn't allowed on the flight log. Pick another." shown under the Begin button. The
  browser still uppercases and trims as the reference does.
  The blocked words are stored only as fingerprints (hashes), never spelled out; add one with
  `node dev/blocklist.mjs <word>` and test names with `node dev/blocklist.mjs --check "<name>"`.

### Site metadata
- **D14. Social and canonical URLs are absolute.** `og:image` and `twitter:image` point at
  `https://php-time-machine.space.fast/og-image.png`, and `og:url` plus `<link rel="canonical">` at the live
  site, as the reference's own comment asks. Setting `og:image` also stops Spacefast injecting its automatic
  screenshot. If the domain changes, update these four. Added `twitter:image:alt` (same text as
  `og:image:alt`). Dropped `<link rel="artifact-thumbnail">`, which only matters for Claude artifacts.

### Game flow changes in `game.js` that follow from the above
- `begin`, `newRun`, `useHint`, `launch`, `debrief` are async and call `public/js/api.js`.
- `startStage` shows the header; `loadStage` fetches the puzzle. `render` has a loading state.
- `launch` retries a failed puzzle fetch; a busy flag blocks double clicks while a request is in flight.
- The briefing's stage counts (`#m-std`, `#m-tour`) come from `GET /api/mission`.
- Callsign is still cleaned client-side, and the server cleans it again (16 chars, uppercase).

## Not departures

Look, copy, sounds, highlighting, keyboard shortcuts, ranks (`rankFor`) and the debrief table follow the
reference as is. Port changes to those directly.
