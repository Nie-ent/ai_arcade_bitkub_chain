import { NextResponse } from "next/server";
import { z } from "zod";
import { setNewPassword } from "@/lib/accounts";

const Body = z.object({ token: z.string().min(10).max(4000), password: z.string().max(100) });

// Sets a new password with the access token from a Supabase recovery link.
export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const r = await setNewPassword(p.data.token, p.data.password);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
