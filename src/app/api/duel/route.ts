import { NextResponse } from "next/server";
import { readPayload, signPayload } from "@/lib/relayer";

export type Duel = { from: string; score: number; words: number; won: boolean; letter: string; ts: number };

// Create a signed challenge link payload (same start letter for the friend).
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Partial<Duel>;
  if (typeof b.letter !== "string" || !/^[a-z]$/.test(b.letter)) return NextResponse.json({ error: "bad letter" }, { status: 400 });
  const duel: Duel = {
    from: String(b.from ?? "A friend").replace(/[^\w .-]/g, "").slice(0, 16) || "A friend",
    score: Math.max(0, Math.min(9999, Math.floor(Number(b.score) || 0))),
    words: Math.max(0, Math.min(30, Math.floor(Number(b.words) || 0))),
    won: !!b.won,
    letter: b.letter,
    ts: Date.now(),
  };
  return NextResponse.json({ token: signPayload(duel) });
}

export async function GET(req: Request) {
  const t = new URL(req.url).searchParams.get("t") ?? "";
  const duel = readPayload<Duel>(t);
  if (!duel) return NextResponse.json({ error: "invalid challenge" }, { status: 400 });
  return NextResponse.json({ duel });
}
