import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import { redis } from "@/lib/rooms";

export type Gloss = { th: string; pos: string; ex: string };
const MODELS = (process.env.JUDGE_MODEL ?? "google/gemini-2.5-flash-lite,openai/gpt-5-nano,anthropic/claude-haiku-4.5").split(",");
const AI_ENABLED = !!(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL === "1");
const mem = new Map<string, Gloss>();
const KEY = (w: string) => `wca:th:${w}`;

/** Thai meaning, part of speech and a short English example for each word. Cached (memory + Redis, 90 days). */
export async function translate(words: string[]): Promise<Record<string, Gloss | null>> {
  const out: Record<string, Gloss | null> = {};
  const missing: string[] = [];
  for (const w of words) {
    if (mem.has(w)) out[w] = mem.get(w)!;
    else missing.push(w);
  }
  if (redis && missing.length) {
    const got = await Promise.all(missing.map((w) => redis!.get<Gloss | string>(KEY(w)).catch(() => null)));
    for (let i = missing.length - 1; i >= 0; i--) {
      const g = got[i];
      const v = typeof g === "string" ? (JSON.parse(g) as Gloss) : g;
      if (v?.th) {
        mem.set(missing[i], v);
        out[missing[i]] = v;
        missing.splice(i, 1);
      }
    }
  }
  if (!missing.length || !AI_ENABLED) {
    for (const w of missing) out[w] = null;
    return out;
  }
  for (const model of MODELS) {
    try {
      const { output } = await generateText({
        model: model.trim(),
        abortSignal: AbortSignal.timeout(8000),
        output: Output.object({
          schema: z.object({
            items: z.array(
              z.object({
                word: z.string(),
                th: z.string().describe("short Thai meaning, the most common sense (1-6 words)"),
                pos: z.string().describe("part of speech in English: noun, verb, adj, adv, ..."),
                ex: z.string().describe("one short, simple English example sentence using the word"),
              }),
            ),
          }),
        }),
        prompt: `For a Thai learner of English, give the Thai meaning of each English word: ${missing.join(", ")}. Keep every word exactly as given, lowercase.`,
      });
      // a single word answered under another form (e.g. "inflated" -> "inflate") still belongs to that word
      const items = missing.length === 1 && output.items.length === 1 ? [{ ...output.items[0], word: missing[0] }] : output.items;
      for (const it of items) {
        const w = it.word.trim().toLowerCase();
        if (!missing.includes(w) || !it.th) continue;
        const g: Gloss = { th: it.th.slice(0, 80), pos: it.pos.slice(0, 16), ex: it.ex.slice(0, 140) };
        mem.set(w, g);
        out[w] = g;
        if (redis) await redis.set(KEY(w), JSON.stringify(g), { ex: 60 * 60 * 24 * 90 }).catch(() => {});
      }
      break;
    } catch {
      /* next model */
    }
  }
  for (const w of missing) if (!(w in out)) out[w] = null;
  return out;
}
