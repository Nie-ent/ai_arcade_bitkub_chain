import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import { VALID } from "@/lib/dict";
import { COUNTRIES } from "@/lib/countries";
import { redis } from "@/lib/rooms";

const JUDGE_MODELS = (process.env.JUDGE_MODEL ?? "google/gemini-2.5-flash-lite,openai/gpt-5-nano,anthropic/claude-haiku-4.5").split(",");
const AI_ENABLED = !!(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL === "1");
const cache = new Map<string, boolean>();

/** Dictionary first; only unknown words go to the AI judge (strict yes/no), and the verdict is cached. */
export async function isRealWord(word: string): Promise<{ ok: boolean; via: "dict" | "cache" | "ai" | "none" }> {
  if (VALID.has(word)) return { ok: true, via: "dict" };
  if (COUNTRIES.has(word)) return { ok: true, via: "dict" }; // country names are allowed
  if (!/^[a-z]{2,20}$/.test(word)) return { ok: false, via: "none" };
  if (cache.has(word)) return { ok: cache.get(word)!, via: "cache" };
  if (redis) {
    const raw = await redis.get<string | number>(`wca:word:${word}`).catch(() => null);
    const v = raw == null ? null : String(raw);
    if (v === "1" || v === "0") {
      cache.set(word, v === "1");
      return { ok: v === "1", via: "cache" };
    }
  }
  if (!AI_ENABLED) return { ok: false, via: "none" };
  for (const model of JUDGE_MODELS) {
    try {
      const { output } = await generateText({
        model: model.trim(),
        abortSignal: AbortSignal.timeout(3500),
        output: Output.object({ schema: z.object({ real: z.boolean() }) }),
        prompt: [
          `Is "${word}" a real, correctly spelled English word found in a standard dictionary (including plurals and verb forms)?`,
          "Answer real=false for proper nouns, brand names, abbreviations, slang spellings, typos, and non-English words.",
          "Be strict.",
        ].join("\n"),
      });
      cache.set(word, output.real);
      if (redis) await redis.set(`wca:word:${word}`, output.real ? "1" : "0", { ex: 60 * 60 * 24 * 30 }).catch(() => {});
      return { ok: output.real, via: "ai" };
    } catch {
      /* try next model */
    }
  }
  return { ok: false, via: "none" };
}
