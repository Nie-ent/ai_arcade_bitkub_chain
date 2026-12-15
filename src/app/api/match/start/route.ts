import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { issueTicket, relayerEnabled } from "@/lib/relayer";

const LETTERS = "abcdefghilmnoprstw"; // same set as the contract's seeded letters

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { pid?: string };
  const pid = typeof body.pid === "string" && /^[\w:-]{6,80}$/.test(body.pid) ? body.pid : null;
  if (!pid) return NextResponse.json({ error: "bad pid" }, { status: 400 });
  const letter = LETTERS[randomInt(LETTERS.length)];
  return NextResponse.json({ letter, ticket: issueTicket({ pid, letter, ts: Date.now() }), onchain: relayerEnabled });
}
