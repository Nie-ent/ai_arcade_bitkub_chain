import { NextResponse } from "next/server";
import { isRealWord } from "@/lib/words";
import { MAX_LEN, MIN_LEN } from "@/lib/rules";
import { readTicket, recordMatch, relayerEnabled } from "@/lib/relayer";
import { chain as kub } from "@/lib/server-chain";

export const maxDuration = 90;

export async function POST(req: Request) {
  if (!relayerEnabled) return NextResponse.json({ ok: false, reason: "On-chain saving is not configured yet" }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { ticket?: string; pid?: string; name?: string; chain?: string[] };
  const t = body.ticket ? readTicket(body.ticket) : null;
  if (!t || t.pid !== body.pid) return NextResponse.json({ ok: false, reason: "Invalid or expired match ticket" }, { status: 400 });
  const words = Array.isArray(body.chain) ? body.chain : [];
  if (words.length === 0 || words.length > 60) return NextResponse.json({ ok: false, reason: "Empty chain" }, { status: 400 });
  // Off-chain checks the contract can't do: real dictionary words. Chain rules are re-checked on-chain.
  for (const [i, w] of words.entries()) {
    if (typeof w !== "string" || w.length < MIN_LEN || w.length > MAX_LEN || !(await isRealWord(w)).ok)
      return NextResponse.json({ ok: false, reason: `Word ${i + 1} is not valid` }, { status: 400 });
  }
  if (words[0][0] !== t.letter) return NextResponse.json({ ok: false, reason: "Wrong start letter" }, { status: 400 });
  const name = (body.name ?? "").replace(/[^\w -]/g, "").slice(0, 24);
  try {
    const r = await recordMatch(t.pid, name, t.letter, words);
    return NextResponse.json({ ok: true, chainId: kub.id, ...r });
  } catch (e) {
    console.error("recordMatch failed", e);
    return NextResponse.json({ ok: false, reason: ((e as { shortMessage?: string }).shortMessage ?? (e as Error).message).slice(0, 160) }, { status: 502 });
  }
}
