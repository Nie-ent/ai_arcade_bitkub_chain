import "server-only";
import { isRealWord } from "@/lib/words";
import { suggestWord } from "@/lib/suggest";
import { generateText, Output } from "ai";
import { z } from "zod";
import { VALID, BOSS_BY_LETTER } from "@/lib/dict";
import { BOSS_HP, CURSE_EVERY, MOBS, nextLetter, needLetterOf, ruleKey, runState, addRule, chainDamage, breaksRule, checkPlayerWord, isRule, normalize, ruleText, type Rule } from "@/lib/rules";

// Tried in order; the first that works is remembered (free-tier gateway accounts can't use every model).
const AI_MODELS = (process.env.BOSS_MODEL ?? "anthropic/claude-haiku-5.5,anthropic/claude-haiku-4.5,google/gemini-2.5-flash-lite,openai/gpt-5-nano")
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);
let workingModel: string | null = null;
const deadModels = new Set<string>();
// On Vercel the gateway authenticates via the per-request OIDC token, so VERCEL=1 is enough.
const AI_ENABLED = !!(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL === "1");

const TAUNTS = [
  "Is that all you've got?",
  "Cute word. Try this one.",
  "My vocabulary is infinite. Yours is not.",
  "Tick tock, human.",
  "I'll ban your favourite letters next.",
  "Feel the chain tighten.",
  "Every word you play makes the next one harder.",
  "Your dictionary is shrinking.",
];
const RULE_LETTERS = "aeiourstnl";
const END_LETTERS = "esytdnr";

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

/** Number of common words the player could still play from `letter` under `rules`. */
function playerOptions(letter: string, used: Set<string>, rules: Rule[]): number {
  let n = 0;
  for (const w of BOSS_BY_LETTER[letter] ?? []) {
    if (used.has(w)) continue;
    if (rules.some((r) => breaksRule(w, r))) continue;
    if (++n >= 12) break;
  }
  return n;
}

function feasible(bossWord: string, used: Set<string>, rules: Rule[]) {
  return playerOptions(nextLetter(bossWord), used, rules) >= 8;
}

export function randomRule(turn: number): Rule {
  const roll = Math.random();
  if (roll < 0.4) return { type: "noLetter", letter: pick([...RULE_LETTERS]) };
  if (roll < 0.7) return { type: "noEnd", letter: pick([...END_LETTERS]) };
  return { type: "minLen", n: Math.min(3 + Math.ceil(turn / 2), 7) };
}

function fallbackBossWord(letter: string, used: Set<string>, rules: Rule[]): string | null {
  const cands = (BOSS_BY_LETTER[letter] ?? []).filter((w) => !used.has(w) && feasible(w, new Set([...used, w]), rules));
  if (!cands.length) return null;
  // Prefer harder endings (fewer common words start with that letter)
  const score = (w: string) => (BOSS_BY_LETTER[nextLetter(w)]?.length ?? 0);
  cands.sort((a, b) => score(a) - score(b));
  const hard = cands.slice(0, Math.max(5, Math.floor(cands.length / 3)));
  return pick(hard);
}

let lastAiError: string | null = null;

const CHECKPOINTS = [0.7, 0.4, 0.2];

async function askAI(letter: string, chain: string[], rules: Rule[]) {
  if (!AI_ENABLED) {
    lastAiError = "ai disabled";
    return null;
  }
  const started = Date.now();
  const order = workingModel ? [workingModel] : AI_MODELS.filter((m) => !deadModels.has(m));
  for (const model of order) {
    const remaining = 3500 - (Date.now() - started);
    if (remaining < 600) break;
    try {
      const { output } = await generateText({
        model,
        abortSignal: AbortSignal.timeout(remaining),
        output: Output.object({
          schema: z.object({
            word: z.string().describe("one common English word, lowercase a-z, starting with the required letter"),
            taunt: z.string().describe("a short, playful villain taunt, max 12 words"),
            rule: z.object({
              type: z.enum(["noLetter", "minLen", "noEnd"]),
              letter: z.string().optional().describe("single lowercase letter for noLetter/noEnd"),
              n: z.number().optional().describe("3-7 for minLen"),
            }),
          }),
        }),
        prompt: [
          "You are the boss of a word-chain duel game. Reply with your next word and a new rule that restricts the player's NEXT word.",
          `Your word MUST start with "${letter}" and must not be any of: ${chain.join(", ") || "(none)"}.`,
          "This is a difficulty checkpoint: the player just pushed you to low HP. Choose the rule that bites hardest, but keep your word common. (The next start letter is rolled by the game.)",
          `Current player rules: ${rules.map(ruleText).join("; ") || "none"}.`,
          "Rule types: noLetter (player word may not contain that letter), noEnd (may not end with that letter), minLen (at least n letters).",
        ].join("\n"),
      });
      workingModel = model;
      lastAiError = null;
      return { ...output, model };
    } catch (e) {
      const msg = ((e as Error).name + ": " + (e as Error).message).slice(0, 200);
      lastAiError = `${model}: ${msg}`;
      console.warn("boss AI failed:", lastAiError);
      if (/free tier|access to this model|not found|does not exist/i.test(msg)) deadModels.add(model);
      if (workingModel === model) workingModel = null;
    }
  }
  return null;
}

export type TurnResult =
  | { ok: false; reason: string; suggest?: string }
  | { ok: true; defeated: true; reason?: string }
  | {
      ok: true;
      defeated: false;
      bossWord: string;
      rule: Rule | null;
      rules: Rule[];
      taunt: string;
      source: "ai" | "fallback";
      checkpoint: boolean;
      model?: string;
      aiError?: string;
    };

export async function playTurn(startLetter: string, chain: string[], rawWord: string, rulesIn: unknown[], bossHp: number | "stages" = BOSS_HP, ruleFrom = 3): Promise<TurnResult> {
  const rules = rulesIn.filter(isRule);
  const word = normalize(rawWord);
  const needLetter = needLetterOf(chain, startLetter);
  const err = checkPlayerWord(word, needLetter, chain, rules);
  if (err) return { ok: false, reason: err };
  const real = await isRealWord(word);
  if (!real.ok) {
    const suggest = suggestWord(word, needLetter, chain, rules);
    return { ok: false, reason: "Not in dictionary", ...(suggest ? { suggest } : {}) };
  }
  const newChain = [...chain, word];
  const playerWords = Math.ceil(newChain.length / 2);
  let checkpoint: boolean;
  let addRuleNow = true;
  if (bossHp === "stages") {
    const prev = runState(chain);
    const next = runState(newChain);
    if (next.won) return { ok: true, defeated: true };
    // AI at checkpoints: the mini-boss enters, or it just took a hit.
    checkpoint = (prev.stage <= MOBS && next.stage > MOBS) || next.miniDmg > prev.miniDmg;
    addRuleNow = next.stage >= ruleFrom; // gentle early monsters (difficulty decides)
  } else {
    const before = chainDamage(chain);
    const after = chainDamage(newChain);
    if (after >= bossHp) return { ok: true, defeated: true };
    // AI only at difficulty checkpoints: when boss HP drops past 70%, 40% and 20% remaining.
    checkpoint = CHECKPOINTS.some((f) => {
      const t = Math.ceil(bossHp * (1 - f));
      return before < t && after >= t;
    });
  }
  const used = new Set(newChain);
  // Curses rotate: a new one when there is none yet, then every CURSE_EVERY player words.
  addRuleNow = addRuleNow && (rules.length === 0 || playerWords % CURSE_EVERY === 0);
  const bossLetter = nextLetter(word);
  const ai = checkpoint ? await askAI(bossLetter, newChain, rules) : null;

  // New rule: AI suggestion if valid, else random. Must leave the player a fair chance.
  let rule: Rule | null = null;
  const candidateRules: Rule[] = [];
  if (ai?.rule && isRule(ai.rule)) candidateRules.push(ai.rule as Rule);
  for (let i = 0; i < 6; i++) candidateRules.push(randomRule(playerWords));
  // a rotation must actually change the curse
  const current = new Set(rules.map((r) => JSON.stringify(r)));
  for (let i = candidateRules.length - 1; i >= 0; i--) if (current.has(JSON.stringify(candidateRules[i]))) candidateRules.splice(i, 1);

  let bossWord: string | null = null;
  let source: "ai" | "fallback" = "fallback";
  const aiWord = ai?.word ? normalize(ai.word) : "";
  for (const r of addRuleNow ? candidateRules : []) {
    const nextRules = addRule(rules, r);
    if (
      aiWord &&
      aiWord[0] === bossLetter &&
      !used.has(aiWord) &&
      VALID.has(aiWord) &&
      aiWord.length <= 20 &&
      feasible(aiWord, new Set([...used, aiWord]), nextRules)
    ) {
      bossWord = aiWord;
      source = "ai";
      rule = r;
      break;
    }
    const fb = fallbackBossWord(bossLetter, used, nextRules);
    if (fb) {
      bossWord = fb;
      rule = r;
      break;
    }
  }
  if (!bossWord) {
    // Boss is stuck: no rule change, any unused word.
    bossWord = fallbackBossWord(bossLetter, used, rules);
    rule = null;
  }
  if (!bossWord) return { ok: true, defeated: true, reason: "Boss ran out of words!" };
  const nextNeed = nextLetter(bossWord);
  if (rule && rule.type === "noLetter" && rule.letter === nextNeed) rule = null;

  return {
    ok: true,
    defeated: false,
    bossWord,
    rule,
    rules: (rule ? addRule(rules, rule) : rules).filter((r) => !(r.type === "noLetter" && r.letter === nextNeed)),
    taunt: (ai?.taunt && ai.taunt.slice(0, 80)) || pick(TAUNTS),
    source,
    checkpoint,
    ...(source === "ai" && ai?.model ? { model: ai.model } : {}),
    ...(checkpoint && source === "fallback" && lastAiError ? { aiError: lastAiError } : {}),
  };
}

/** A rule that leaves the player a fair chance from `need` (never bans the letter they must start with). */
export function safeRule(need: string, used: Set<string>, rules: Rule[], turn: number): Rule | null {
  for (let i = 0; i < 12; i++) {
    const r = randomRule(turn);
    if (r.type === "noLetter" && r.letter === need) continue;
    if (playerOptions(need, used, addRule(rules, r)) >= 8) return r;
  }
  return null;
}

/** A start letter the player can actually use under the current rules. */
export function safeLetter(rules: Rule[], used: Set<string> = new Set(), avoid = ""): string {
  const letters = [..."abcdefghilmnoprstw"].filter((l) => l !== avoid && playerOptions(l, used, rules) >= 8);
  return pick(letters.length ? letters : [..."st"]);
}

/**
 * After the player is hit: swap the boss's last word for another one (same link from the player's
 * word, different ending) so the player gets a fresh start letter. The chain stays valid for the contract.
 */
export function rerollBossWord(chain: string[], rules: Rule[]): string | null {
  if (chain.length < 2) return null;
  const current = chain[chain.length - 1];
  const from = current[0];
  const used = new Set(chain);
  const cands = (BOSS_BY_LETTER[from] ?? []).filter(
    (w) => !used.has(w) && nextLetter(w) !== nextLetter(current) && feasible(w, new Set([...used, w]), rules),
  );
  return cands.length ? pick(cands) : null;
}

/** A referee word (versus): starts with `need`, unused, leaves a fair next letter, ends differently. */
export function refereeWord(need: string, chain: string[], rules: Rule[]): string | null {
  const used = new Set(chain);
  const cands = (BOSS_BY_LETTER[need] ?? []).filter((w) => !used.has(w) && nextLetter(w) !== need && feasible(w, new Set([...used, w]), rules));
  return cands.length ? pick(cands) : null;
}
