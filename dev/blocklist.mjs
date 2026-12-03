// Fingerprint a word for the callsign blocklist in public/functions/_lib/callsign.js, so the word itself
// never has to be written into the code.
//
//   node dev/blocklist.mjs <word> [more words…]     prints each word's fingerprint
//   node dev/blocklist.mjs --check "<callsign>"      says whether a callsign would be refused
//
// Paste a printed fingerprint into STEMS (blocked anywhere in a name; only for stems that never appear
// inside ordinary words), WORDS (blocked only as a whole word) or INNOCENT (an ordinary word that contains
// a stem). Then restart dev/server.mjs and try a few ordinary names with --check to be sure nothing innocent
// got caught. Fingerprints are of the decoded word, so "w0rd", "W O R D" and "wooord" need no entries of
// their own. Number codes are fingerprinted as typed.
import { squash, fingerprint, cleanCallsign } from "../public/functions/_lib/callsign.js";

const args = process.argv.slice(2);
if (!args.length) {
  console.log('Usage: node dev/blocklist.mjs <word> [more words…]\n       node dev/blocklist.mjs --check "<callsign>"');
  process.exit(1);
}
if (args[0] === "--check") {
  for (const name of args.slice(1)) {
    const r = cleanCallsign(name);
    console.log(JSON.stringify(name) + " → " + (r.error ? "refused" : "allowed as " + r.callsign));
  }
} else {
  for (const word of args) {
    const key = /^\d+$/.test(word) ? word : squash(word);
    console.log('"' + fingerprint(key) + '"');
  }
}
