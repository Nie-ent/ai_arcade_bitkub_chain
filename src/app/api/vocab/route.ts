import { NextResponse } from "next/server";
import { z } from "zod";
import { translate } from "@/lib/translate";

const Body = z.object({ words: z.array(z.string().regex(/^[a-z]{2,20}$/)).min(1).max(30) });

/** Thai glosses for the word book. */
export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const glosses = await translate([...new Set(p.data.words)]);
  return NextResponse.json({ glosses });
}
