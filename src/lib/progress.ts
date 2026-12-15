"use client";
// Off-chain player progression (today: stored on this device). Coins are in-game only: no purchase with money or crypto.

export type OutfitId = "apprentice" | "chrono" | "guardian" | "fortune" | "golden";

export const OUTFITS: Record<OutfitId, { name: string; bonus: string; img: string }> = {
  apprentice: { name: "Apprentice", bonus: "No bonus", img: "/assets/mage-apprentice.png" },
  chrono: { name: "Chrono Mage", bonus: "+3s to answer", img: "/assets/mage-chrono.png" },
  guardian: { name: "Heart Guardian", bonus: "+1 heart", img: "/assets/mage-guardian.png" },
  fortune: { name: "Fortune Fox", bonus: "2× coins", img: "/assets/mage-fortune.png" },
  golden: { name: "Golden Archmage", bonus: "USDT pass · cosmetic", img: "/assets/mage-golden.png" },
};

export const BOX_COST = 60;

export type Progress = { coins: number; owned: OutfitId[]; equipped: OutfitId; wins: number; games: number };
const KEY = "wca:progress";
const DEFAULT: Progress = { coins: 0, owned: ["apprentice"], equipped: "apprentice", wins: 0, games: 0 };

export function loadProgress(): Progress {
  try {
    return { ...DEFAULT, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Progress>) };
  } catch {
    return DEFAULT;
  }
}
export function saveProgress(p: Progress) {
  localStorage.setItem(KEY, JSON.stringify(p));
}

export const extraSeconds = (o: OutfitId) => (o === "chrono" ? 3 : 0);
export const extraHearts = (o: OutfitId) => (o === "guardian" ? 1 : 0);

export function coinsFor(won: boolean, playerWords: number, o: OutfitId) {
  const base = won ? 30 + playerWords * 3 : playerWords;
  return o === "fortune" ? base * 2 : base;
}

/** Open a box: a random outfit you don't own yet, or 25 coins back if you own them all. */
export function openBox(p: Progress): { next: Progress; got: OutfitId | null } {
  if (p.coins < BOX_COST) return { next: p, got: null };
  // the Golden Archmage comes only from the USDT pass, never from a box
  const missing = (Object.keys(OUTFITS) as OutfitId[]).filter((o) => o !== "golden" && !p.owned.includes(o));
  if (missing.length === 0) return { next: { ...p, coins: p.coins - BOX_COST + 25 }, got: null };
  const got = missing[Math.floor(Math.random() * missing.length)];
  return { next: { ...p, coins: p.coins - BOX_COST, owned: [...p.owned, got] }, got };
}

// ---- display names ----
const BLOCK = ["fuck", "shit", "bitch", "cunt", "nigg", "fag", "rape", "porn", "admin", "kubchain", "bitkub"];
export function cleanName(raw: string): { ok: true; name: string } | { ok: false; reason: string } {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 3 || name.length > 16) return { ok: false, reason: "3–16 characters" };
  if (!/^[A-Za-z0-9 _.-]+$/.test(name)) return { ok: false, reason: "Letters, numbers, space, _ . - only" };
  if (/^0x[0-9a-f]{6,}/i.test(name)) return { ok: false, reason: "Pick a name, not an address" };
  if (BLOCK.some((b) => name.toLowerCase().includes(b))) return { ok: false, reason: "Please choose another name" };
  return { ok: true, name };
}
