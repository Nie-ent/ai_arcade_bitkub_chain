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
export const MAX_RULES = 3; // curses stack up to 3 (the oldest drops off)
export const CURSE_EVERY = 3; // a new curse is added every 3 player words

// ---- Next letter (must match WordChainArena.nextLetterOf) ----
// Each word picks a random-looking next start letter from its keccak256 hash, so the
// chain is varied but still verifiable on-chain. Only letters with many common words.
export const LETTER_POOL = "abcdefghilmnoprstw";
export function nextLetter(word: string): string {
  const h = keccak256(toBytes(word));
  return LETTER_POOL[parseInt(h.slice(2, 4), 16) % LETTER_POOL.length];
}
/** Drops any "no letter X" curse that bans the letter the next word must start with. */
export function fairRules(rules: Rule[], need: string): Rule[] {
  return rules.filter((r) => !(r.type === "noLetter" && r.letter === need));
}
/** The letter the next word must start with. */
export function needLetterOf(chain: string[], startLetter: string): string {
  return chain.length ? nextLetter(chain[chain.length - 1]) : startLetter;
}
/** Player words until the curse changes (1..CURSE_EVERY). */
export function curseIn(playerWords: number): number {
  return CURSE_EVERY - (playerWords % CURSE_EVERY);
}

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

// ---- Stages: 4 monsters (one correct word each), then the mini-boss. ----
export const MOBS = 4;
export const MINI_HP = 4; // must match contract
export const MINI_EVERY = 3; // mini-boss only takes a hit on every 3rd word

export const STAGES = [
  { name: "Ink Slime", img: "/assets/slime.png", filter: "" },
  { name: "Vowel Bat", img: "/assets/bat.png", filter: "" },
  { name: "Ember Slime", img: "/assets/slime.png", filter: "hue-rotate(250deg) saturate(1.6)" },
  { name: "Shadow Bat", img: "/assets/bat.png", filter: "hue-rotate(140deg) brightness(0.9)" },
  { name: "Lexicon Golem", img: "/assets/golem.png", filter: "" },
] as const;

export type RunState = { stage: number; miniDmg: number; charge: number; won: boolean };

/** Where a run stands after `chain` (player words at even indices). Deterministic, mirrors the contract. */
export function runState(chain: string[]): RunState {
  let miniDmg = 0;
  let k = 0;
  for (let i = 0; i < chain.length; i += 2, k++) {
    if (k < MOBS) continue;
    const j = k - MOBS;
    if ((j + 1) % MINI_EVERY === 0) miniDmg += hitOf(chain[i], k).dmg;
  }
  const stage = Math.min(k, MOBS) + 1; // 1..5
  const charge = k > MOBS ? (k - MOBS) % MINI_EVERY : 0;
  return { stage: Math.min(stage, 5), miniDmg, charge, won: miniDmg >= MINI_HP };
}
