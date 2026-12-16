import { NextResponse } from "next/server";
import { z } from "zod";
import { createAccount } from "@/lib/accounts";

const Body = z.object({ email: z.string().max(254), password: z.string().max(100), name: z.string().max(40).optional() });

// Creates the account; the client then signs in with the "email" credentials provider.
export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const r = await createAccount(p.data.email, p.data.password, p.data.name ?? "", `${new URL(req.url).origin}/account`);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ ok: true, confirm: !!r.confirm });
}
