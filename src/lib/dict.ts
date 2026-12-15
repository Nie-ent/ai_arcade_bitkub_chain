import "server-only";
import validRaw from "@/data/valid.json";
import commonRaw from "@/data/common.json";

/** Everything a player may type (SCOWL via wordlist-english). */
export const VALID = new Set<string>((validRaw as string).split(" "));

/** Common words (3-9 letters) the boss plays from. */
export const BOSS_WORDS: string[] = (commonRaw as string).split(" ");

export const BOSS_BY_LETTER: Record<string, string[]> = {};
for (const w of BOSS_WORDS) (BOSS_BY_LETTER[w[0]] ??= []).push(w);
