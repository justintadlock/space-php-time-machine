# PHP Time Machine

A game that teaches WordPress developers modern PHP, published on Spacefast at
https://php-time-machine.space.fast/ (public on purpose).

- `.claude/reference/php-time-machine/` is Justin's prototype (`index.html` plus icons, manifest and social
  image) and the design source. He keeps replacing it. When it changes, sync the changes into `public/`
  following `.claude/departures.md`, and keep that file up to date. Never undo a departure listed there without asking.
- Scoring is server-authoritative: answers, timing and scores live in `public/functions/`. Never move
  answers or score calculation into the browser.
- Run locally with `node dev/server.mjs` (Node 22.5+), then open http://127.0.0.1:8765/.
- Don't commit or push; Justin reviews and does that. Pushing `master` deploys to Spacefast.
