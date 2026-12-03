// Callsigns go on a public leaderboard. Keep them short, plain and clean.
//
// cleanCallsign(raw) → { callsign } or { error }
//   - Only A–Z, 0–9, space, dot, hyphen and underscore survive (no look-alike Unicode, no markup), uppercased,
//     16 characters max. Empty becomes "ANON CREW".
//   - Refuses abusive callsigns, seeing through common disguises: l33t digits and symbols, separators between
//     letters, and stretched letters.
//
// The blocked words are stored as fingerprints (32-bit FNV-1a hashes of the decoded word), so they aren't
// spelled out here. To add one, run:  node dev/blocklist.mjs <word>   and paste the line it prints.

const MAX = 16;

// Blocked anywhere in the name, even across separators. Only stems that don't hide inside ordinary words.
const STEMS = new Set(["08249237", "0a0f8e67", "17b84d5c", "18a40a3d", "193c3a5d", "20e05780", "24471e5a", "274cc8e6", "312d9805", "36c9c3b0", "37806886", "434859f8", "4486f243", "54882378", "5e70e3f3", "6143ff13", "6c14a296", "6c6af64f", "6cd5e87b", "6d26eec5", "7c9ae63f", "7db12728", "802bffde", "81602170", "82f8e57e", "8519f92b", "8b8aca44", "8d8e8281", "8ea4a899", "91b887d3", "91e43548", "948002a1", "9670177a", "970e8106", "98bd2385", "a49a9c69", "a82e48c3", "a856eb33", "addb803d", "b84286a1", "b99bf986", "ba509fa3", "bce248a6", "cae06e0b", "d1aee6e5", "d5d8a072", "d87f8d39", "e6774d4a", "e90a4473", "eac78a06", "eb4fbc6d", "ef08753c", "f729446a", "fbac3834", "fd6086e9", "fd84968f", "fe3bdcc1"]);
// Blocked only as a whole word, so ordinary words that merely contain them (CLASS, GRAPE, THERAPIST,
// CRISIS, PAKISTAN, COCKPIT…) stay allowed. Number codes are fingerprinted as typed.
const WORDS = new Set(["1414e96a", "17760eaa", "1a7e40b3", "1d016fdd", "391b8760", "41ecf2d2", "5440dc13", "5e25208d", "6537d094", "6a1ec5ee", "718d53ba", "7326f837", "7df6521e", "7e8dde33", "853febae", "86c6a0d4", "905502f5", "90e6aff9", "99231a9c", "9ad9074a", "a01b13e7", "a38c0fc5", "a6ca6ccb", "b1f8089d", "b312c8d3", "b70ae53e", "b90aa4f5", "bbe70fee", "cbedab6c", "d1c0fef2", "d22719e7", "d7337605", "dc08ae09", "ddfb81e8", "e00925c8", "ed561f98", "ee0c38ea", "efc39037", "f08dd14b", "f6a4b84e"]);
// Ordinary words (place names, foods) that contain a stem; cut out before the stem check.
const INNOCENT = new Set(["50ccd9de", "745981d8", "85ac4d06", "dbf1efd8"]);

const LEET = { "0": "o", "1": "i", "!": "i", "|": "i", "3": "e", "4": "a", "@": "a", "5": "s", "$": "s", "7": "t", "+": "t", "8": "b", "9": "g", "6": "g" };

// Letters only, l33t decoded, runs of one letter collapsed ("SH00OT" → "shot").
export function squash(s) {
  let out = "";
  for (const ch of s.toLowerCase()) {
    const c = LEET[ch] ?? ch;
    if (c >= "a" && c <= "z" && out[out.length - 1] !== c) out += c;
  }
  return out;
}

export function fingerprint(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

// Every [start, end) slice of s whose fingerprint is in set.
function hits(s, set) {
  const out = [];
  for (let i = 0; i < s.length; i++) for (let j = i + 2; j <= s.length; j++) if (set.has(fingerprint(s.slice(i, j)))) out.push([i, j]);
  return out;
}

function abusive(text) {
  const words = text.toLowerCase().split(/[\s.\-_]+/).filter(Boolean);
  // Whole words, as typed (for number codes) and decoded. A one-letter-per-word name ("X Y Z") is also
  // read as a single word.
  const candidates = [...words, ...words.map(squash)];
  if (words.length > 1 && words.every((w) => squash(w).length <= 1 || /^\d+$/.test(w))) candidates.push(squash(words.join("")));
  if (candidates.some((w) => WORDS.has(fingerprint(w)))) return true;
  // Stems anywhere, with separators removed and innocent words cut out.
  let joined = squash(words.join(""));
  for (const [i, j] of hits(joined, INNOCENT).reverse()) joined = joined.slice(0, i) + " " + joined.slice(j);
  return joined.split(" ").some((part) => hits(part, STEMS).length > 0);
}

export function cleanCallsign(raw) {
  const callsign = String(raw ?? "")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")   // É → E
    .toUpperCase()
    .replace(/[^A-Z0-9 ._\-]/g, "")
    .replace(/\s+/g, " ").trim()
    .slice(0, MAX).trim() || "ANON CREW";
  // Check what was typed too, before symbols were stripped (symbols can stand in for letters).
  if (abusive(callsign) || abusive(String(raw ?? "").normalize("NFKD").slice(0, 64))) {
    return { error: "That callsign isn't allowed on the flight log. Pick another." };
  }
  return { callsign };
}
