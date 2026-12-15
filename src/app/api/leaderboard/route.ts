import { NextResponse } from "next/server";
import { abi, arenaAddress, chain, publicClient } from "@/lib/server-chain";

export async function GET() {
  if (!arenaAddress) return NextResponse.json({ chainId: chain.id, board: [] });
  try {
    const board = (await publicClient.readContract({ address: arenaAddress, abi, functionName: "leaderboard" })) as {
      player: string;
      score: number;
    }[];
    return NextResponse.json(
      { chainId: chain.id, board: board.map((e) => ({ player: e.player, score: Number(e.score) })) },
      { headers: { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30" } },
    );
  } catch (e) {
    return NextResponse.json({ chainId: chain.id, board: [], error: (e as Error).message.slice(0, 120) }, { status: 502 });
  }
}
