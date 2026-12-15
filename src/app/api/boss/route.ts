import { NextResponse } from "next/server";
import { z } from "zod";
import { playTurn } from "@/lib/boss";

const BodySchema = z.object({
  startLetter: z.string().regex(/^[a-z]$/),
  chain: z.array(z.string()).max(60),
  word: z.string().max(40),
  rules: z.array(z.unknown()).max(5),
  ruleFrom: z.number().int().min(1).max(5).optional(),
});

export async function POST(req: Request) {
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, reason: "Bad request" }, { status: 400 });
  const { startLetter, chain, word, rules, ruleFrom } = parsed.data;
  return NextResponse.json(await playTurn(startLetter, chain, word, rules, "stages", ruleFrom ?? 3));
}
