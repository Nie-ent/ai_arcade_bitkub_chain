import { NextResponse } from "next/server";
import { z } from "zod";
import { sendAccountEmail } from "@/lib/accounts";

const Body = z.object({ kind: z.enum(["recover", "resend"]), email: z.string().max(254) });

// Forgot password / resend confirmation. The answer never says whether the email has an account.
export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  await sendAccountEmail(p.data.kind, p.data.email, `${new URL(req.url).origin}/account`);
  return NextResponse.json({ ok: true });
}
