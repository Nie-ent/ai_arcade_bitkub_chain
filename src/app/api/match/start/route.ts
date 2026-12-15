import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { issueTicket, readPayload, relayerEnabled } from "@/lib/relayer";
import { auth, googleEnabled } from "@/auth";

const LETTERS = "abcdefghilmnoprstw"; // same set as the contract's seeded letters

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { pid?: string; duel?: string };
  // Signed-in Google players get their verified id; guests send their own random id.
  const session = googleEnabled ? await auth().catch(() => null) : null;
  const googlePid = (session as unknown as { pid?: string } | null)?.pid;
  const guestPid = typeof body.pid === "string" && /^guest:[\w-]{6,80}$/.test(body.pid) ? body.pid : null;
  const pid = googlePid ?? guestPid;
  if (!pid) return NextResponse.json({ error: "bad pid" }, { status: 400 });
  const duel = body.duel ? readPayload<{ letter: string }>(body.duel) : null;
  const letter = duel && /^[a-z]$/.test(duel.letter) ? duel.letter : LETTERS[randomInt(LETTERS.length)];
  return NextResponse.json({ letter, pid, ticket: issueTicket({ pid, letter, ts: Date.now() }), onchain: relayerEnabled });
}
