// Shared game rules (client + server).

export type Rule =
  | { type: "noLetter"; letter: string }
  | { type: "minLen"; n: number }
  | { type: "noEnd"; letter: string };

export const MIN_LEN = 2;
export const MAX_LEN = 20;
export const BOSS_HP = 10; // must match contract
export const PLAYER_HP = 3;
export const MAX_RULES = 3;

export function ruleText(r: Rule): string {
  switch (r.type) {
    case "noLetter":
      return `No letter "${r.letter.toUpperCase()}"`;
    case "minLen":
      return `At least ${r.n} letters`;
    case "noEnd":
      return `Can't end with "${r.letter.toUpperCase()}"`;
  }
}

export function ruleKey(r: Rule): string {
  return r.type === "minLen" ? "minLen" : `${r.type}:${r.letter}`;
}

export function breaksRule(word: string, r: Rule): boolean {
  switch (r.type) {
    case "noLetter":
      return word.includes(r.letter);
    case "minLen":
      return word.length < r.n;
    case "noEnd":
      return word.endsWith(r.letter);
  }
}

export function normalize(w: string): string {
  return w.trim().toLowerCase();
}

/** Checks everything except dictionary membership. Returns an error message or null. */
export function checkPlayerWord(word: string, needLetter: string, used: string[], rules: Rule[]): string | null {
  if (!/^[a-z]+$/.test(word)) return "Letters a-z only";
  if (word.length < MIN_LEN || word.length > MAX_LEN) return `Length ${MIN_LEN}-${MAX_LEN}`;
  if (word[0] !== needLetter) return `Must start with "${needLetter.toUpperCase()}"`;
  if (used.includes(word)) return "Already used";
  for (const r of rules) if (breaksRule(word, r)) return `Banned: ${ruleText(r)}`;
  return null;
}

/** Adds a rule, replacing a same-kind rule or the oldest when full. */
export function addRule(rules: Rule[], r: Rule): Rule[] {
  const k = ruleKey(r);
  const rest = rules.filter((x) => ruleKey(x) !== k);
  const next = [...rest, r];
  return next.length > MAX_RULES ? next.slice(next.length - MAX_RULES) : next;
}

export function isRule(x: unknown): x is Rule {
  if (!x || typeof x !== "object") return false;
  const r = x as Record<string, unknown>;
  if (r.type === "minLen") return typeof r.n === "number" && r.n >= 3 && r.n <= 7;
  if (r.type === "noLetter" || r.type === "noEnd")
    return typeof r.letter === "string" && /^[a-z]$/.test(r.letter);
  return false;
}
