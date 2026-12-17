import "server-only";
import { BOSS_WORDS, VALID } from "@/lib/dict";
import { checkPlayerWord, type Rule } from "@/lib/rules";

// Words grouped by first letter, built on first use.
let byLetter: Map<string, string[]> | null = null;
const COMMON = new Set(BOSS_WORDS);

function index() {
  if (byLetter) return byLetter;
  byLetter = new Map();
  for (const w of VALID) {
    const l = w[0];
    if (!l) continue;
    let arr = byLetter.get(l);
    if (!arr) byLetter.set(l, (arr = []));
    arr.push(w);
  }
  return byLetter;
}

/** Optimal string alignment distance (insert, delete, substitute, swap two neighbours), or max+1 once it is over max. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const n = b.length;
  let prev2: number[] = [];
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[n];
}

/** Spelling by sound, so "elefant" is close to "elephant" and "fone" to "phone". */
const sound = (w: string) =>
  w.replace(/ph/g, "f").replace(/ck/g, "k").replace(/q/g, "k").replace(/c(?=[eiy])/g, "s").replace(/c/g, "k").replace(/z/g, "s").replace(/(.)\1+/g, "$1");
const sorted = (w: string) => [...w].sort().join("");

/**
 * The word the player most likely meant: a real word that is legal right now (start letter, not
 * used, no curse broken) and one or two typos away. Common words win ties. Null when nothing is close.
 */
export function suggestWord(typed: string, need: string, used: string[], rules: Rule[]): string | null {
  const w = typed.trim().toLowerCase();
  if (!/^[a-z]{2,20}$/.test(w)) return null;
  const max = w.length <= 4 ? 1 : 2;
  const wSound = sound(w);
  const wSorted = sorted(w);
  let best: { word: string; score: number } | null = null;
  for (const c of index().get(need) ?? []) {
    if (c === w || Math.abs(c.length - w.length) > max + 1) continue;
    const d = Math.min(distance(w, c, max), distance(wSound, sound(c), max));
    if (d > max) continue;
    // lower is better: fewest typos, same letters in another order, common words, same length
    const score = d * 10 + (sorted(c) === wSorted ? -5 : 0) + (COMMON.has(c) ? 0 : 4) + (c.length === w.length ? 0 : 1);
    if (best && score >= best.score) continue;
    if (checkPlayerWord(c, need, used, rules)) continue;
    best = { word: c, score };
  }
  return best?.word ?? null;
}
