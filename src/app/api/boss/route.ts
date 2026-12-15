import { NextResponse } from "next/server";
import { generateText, Output } from "ai";
import { z } from "zod";
import { VALID, BOSS_BY_LETTER } from "@/lib/dict";
import { BOSS_HP, addRule, chainDamage, breaksRule, checkPlayerWord, isRule, normalize, ruleText, type Rule } from "@/lib/rules";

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

const BodySchema = z.object({
  startLetter: z.string().regex(/^[a-z]$/),
  chain: z.array(z.string()).max(60),
  word: z.string().max(40),
  rules: z.array(z.unknown()).max(5),
});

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
  return playerOptions(bossWord[bossWord.length - 1], used, rules) >= 8;
}

function randomRule(turn: number): Rule {
  const roll = Math.random();
  if (roll < 0.4) return { type: "noLetter", letter: pick([...RULE_LETTERS]) };
  if (roll < 0.7) return { type: "noEnd", letter: pick([...END_LETTERS]) };
  return { type: "minLen", n: Math.min(3 + Math.ceil(turn / 2), 7) };
}

function fallbackBossWord(letter: string, used: Set<string>, rules: Rule[]): string | null {
  const cands = (BOSS_BY_LETTER[letter] ?? []).filter((w) => !used.has(w) && feasible(w, new Set([...used, w]), rules));
  if (!cands.length) return null;
  // Prefer harder endings (fewer common words start with that letter)
  const score = (w: string) => (BOSS_BY_LETTER[w[w.length - 1]]?.length ?? 0);
  cands.sort((a, b) => score(a) - score(b));
  const hard = cands.slice(0, Math.max(5, Math.floor(cands.length / 3)));
  return pick(hard);
}

let lastAiError: string | null = null;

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
          "Pick a word whose LAST letter makes life hard for the player, but keep it a common word.",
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

export async function POST(req: Request) {
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, reason: "Bad request" }, { status: 400 });
  const { startLetter, chain } = parsed.data;
  const rules = parsed.data.rules.filter(isRule);
  const word = normalize(parsed.data.word);

  const needLetter = chain.length ? chain[chain.length - 1].slice(-1) : startLetter;
  const err = checkPlayerWord(word, needLetter, chain, rules);
  if (err) return NextResponse.json({ ok: false, reason: err });
  if (!VALID.has(word)) return NextResponse.json({ ok: false, reason: "Not in dictionary" });

  const newChain = [...chain, word];
  const playerWords = Math.ceil(newChain.length / 2);
  if (chainDamage(newChain) >= BOSS_HP) return NextResponse.json({ ok: true, defeated: true });

  const used = new Set(newChain);
  const bossLetter = word.slice(-1);
  const ai = await askAI(bossLetter, newChain, rules);

  // New rule: AI suggestion if valid, else random. Must leave the player a fair chance.
  let rule: Rule | null = null;
  const candidateRules: Rule[] = [];
  if (ai?.rule && isRule(ai.rule)) candidateRules.push(ai.rule as Rule);
  for (let i = 0; i < 6; i++) candidateRules.push(randomRule(playerWords));

  let bossWord: string | null = null;
  let source: "ai" | "fallback" = "fallback";
  const aiWord = ai?.word ? normalize(ai.word) : "";
  for (const r of candidateRules) {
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
  if (!bossWord) return NextResponse.json({ ok: true, defeated: true, reason: "Boss ran out of words!" });

  return NextResponse.json({
    ok: true,
    defeated: false,
    bossWord,
    rule,
    rules: rule ? addRule(rules, rule) : rules,
    taunt: (ai?.taunt && ai.taunt.slice(0, 80)) || pick(TAUNTS),
    source,
    ...(source === "ai" && ai?.model ? { model: ai.model } : {}),
    ...(source === "fallback" && lastAiError ? { aiError: lastAiError } : {}),
  });
}
