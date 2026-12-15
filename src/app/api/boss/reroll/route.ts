import { NextResponse } from "next/server";
import { z } from "zod";
import { rerollBossWord } from "@/lib/boss";
import { isRule } from "@/lib/rules";

// Player was hit: the boss swaps its last word so the player gets a fresh start letter.
const Body = z.object({ chain: z.array(z.string()).min(2).max(60), rules: z.array(z.unknown()).max(5) });

export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ ok: false }, { status: 400 });
  const bossWord = rerollBossWord(p.data.chain, p.data.rules.filter(isRule));
  return NextResponse.json(bossWord ? { ok: true, bossWord } : { ok: false });
}
