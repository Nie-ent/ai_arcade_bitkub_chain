import { NextResponse } from "next/server";
import { abi, arenaAddress, chain, publicClient } from "@/lib/server-chain";

const isAddressKey = (k: string) => /^0x0{24}/i.test(k);

export async function GET() {
  const address = arenaAddress;
  if (!address) return NextResponse.json({ chainId: chain.id, board: [] });
  try {
    const board = (await publicClient.readContract({ address, abi, functionName: "leaderboard" })) as {
      player: `0x${string}`;
      score: number;
    }[];
    const rows = await Promise.all(
      board.map(async (e) => {
        if (isAddressKey(e.player)) return { player: `0x${e.player.slice(26)}`, name: null, score: Number(e.score) };
        const name = (await publicClient
          .readContract({ address, abi, functionName: "nameOf", args: [e.player] })
          .catch(() => "")) as string;
        return { player: e.player, name: name || "Guest", score: Number(e.score) };
      }),
    );
    return NextResponse.json(
      { chainId: chain.id, board: rows },
      { headers: { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30" } },
    );
  } catch (e) {
    return NextResponse.json({ chainId: chain.id, board: [], error: (e as Error).message.slice(0, 120) }, { status: 502 });
  }
}
