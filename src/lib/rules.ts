import { keccak256, toBytes } from "viem";

// Shared game rules (client + server).

export type Rule =
  | { type: "noLetter"; letter: string }
  | { type: "minLen"; n: number }
  | { type: "noEnd"; letter: string };

export const MIN_LEN = 2;
export const MAX_LEN = 20;
export const BOSS_HP = 10; // damage to defeat the boss; must match contract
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

// ---- Damage (must match WordChainArena.damageOf) ----

export const CRIT_LEN = 7;
export const COMBO_EVERY = 5;

export type Hit = { dmg: number; crit: boolean; lucky: boolean; combo: boolean };

/** Damage of the k-th player word (0-based). */
export function hitOf(word: string, k: number): Hit {
  const h = keccak256(toBytes(word));
  const lucky = parseInt(h.slice(-2), 16) % 5 === 0;
  const crit = word.length >= CRIT_LEN;
  const combo = (k + 1) % COMBO_EVERY === 0;
  return { dmg: (crit || lucky ? 2 : 1) + (combo ? 1 : 0), crit, lucky, combo };
}

/** Total damage dealt by the player words (even indices) of a chain. */
export function chainDamage(chain: string[]): number {
  let d = 0;
  for (let i = 0; i < chain.length; i += 2) d += hitOf(chain[i], i / 2).dmg;
  return d;
}
