// Story mode: a path of levels; each level is a full 5-stage run with its own pressure.
export type Diff = "easy" | "normal" | "hard";

export const DIFFS: Record<Diff, { label: string; hearts: number; secs: number; ruleFrom: number; blurb: string }> = {
  easy: { label: "EASY", hearts: 1, secs: 5, ruleFrom: 4, blurb: "+1 heart, +5s, fewer bans" },
  normal: { label: "NORMAL", hearts: 0, secs: 0, ruleFrom: 3, blurb: "the classic duel" },
  hard: { label: "HARD", hearts: -1, secs: -4, ruleFrom: 1, blurb: "-1 heart, -4s, bans from stage 1" },
};

export const LEVELS = [
  { name: "Ink Meadow", icon: "🌱" },
  { name: "Vowel Caves", icon: "🦇" },
  { name: "Ember Path", icon: "🔥" },
  { name: "Shadow Bridge", icon: "🌉" },
  { name: "Rune Ruins", icon: "🏛️" },
  { name: "Frost Glyphs", icon: "❄️" },
  { name: "Storm Spire", icon: "⚡" },
  { name: "Golem Throne", icon: "👑" },
];

/** Per-level modifiers on top of the difficulty. Level is 1-based. */
export function levelCfg(level: number, diff: Diff) {
  const d = DIFFS[diff];
  return {
    hearts: Math.max(1, 3 + d.hearts),
    secs: d.secs - Math.floor((level - 1) / 2), // a little less time every 2 levels
    ruleFrom: Math.max(1, d.ruleFrom - Math.floor((level - 1) / 3)), // bans start earlier later on
  };
}

export const starsFor = (won: boolean, heartsLeft: number, maxHearts: number) =>
  !won ? 0 : heartsLeft >= maxHearts ? 3 : heartsLeft >= maxHearts - 1 ? 2 : 1;

type StarMap = Record<Diff, Record<number, number>>;
const KEY = "wca:story";

export function loadStars(): StarMap {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (s && s.easy && s.normal && s.hard) return s;
  } catch {}
  return { easy: {}, normal: {}, hard: {} };
}

export function saveStars(diff: Diff, level: number, stars: number): StarMap {
  const s = loadStars();
  if ((s[diff][level] ?? 0) < stars) s[diff][level] = stars;
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}

export const unlocked = (s: StarMap, diff: Diff, level: number) => level === 1 || (s[diff][level - 1] ?? 0) > 0;
