// ---------- PHP syntax highlighting ----------
const KW = new Set("abstract array as break case catch class clone const continue default do echo else elseif enum extends final finally fn for foreach function get global if implements instanceof interface isset match namespace new null true false private protected public readonly return set static switch throw trait try unset use while yield".split(" "));
const TYPES = new Set("string int float bool void mixed never iterable callable object self parent".split(" "));
const RX = /(\/\*[\s\S]*?\*\/|\/\/.*$)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")|(#\[[^\]]*\])|(\$[A-Za-z_]\w*)|(\b\d+(?:\.\d+)?\b)|(\\?[A-Za-z_][\w\\]*)|(\|>|=>|\?->|->|\?\?=|\?\?|<=>|\.\.\.|\?|::)/g;
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export function hl(src) {
  let out = "", last = 0, m;
  RX.lastIndex = 0;
  while ((m = RX.exec(src))) {
    out += esc(src.slice(last, m.index));
    const tok = m[0], next = src[m.index + tok.length];
    let cls = "";
    if (m[1]) cls = "m"; else if (m[2]) cls = "s"; else if (m[3]) cls = "a"; else if (m[4]) cls = "v"; else if (m[5]) cls = "n"; else if (m[7]) cls = "o";
    else if (m[6]) {
      const low = tok.toLowerCase();
      if (KW.has(low) && !(next === "(" && (low === "get" || low === "set"))) cls = "k";
      else if (TYPES.has(low)) cls = "t";
      else if (/^\\?[A-Z]/.test(tok)) cls = "c";
      else if (next === "(") cls = "f";
    }
    out += cls ? '<span class="' + cls + '">' + esc(tok) + "</span>" : esc(tok);
    last = m.index + tok.length;
  }
  return out + esc(src.slice(last));
}
