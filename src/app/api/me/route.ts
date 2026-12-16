import { NextResponse, connection } from "next/server";
import { auth, authEnabled, googleEnabled } from "@/auth";
import { emailEnabled, supabaseEnabled } from "@/lib/accounts";
import { coopEnabled } from "@/lib/rooms";

export async function GET() {
  await connection(); // always per-request (session cookie)
  if (!authEnabled) return NextResponse.json({ google: false, email: false, user: null, coop: coopEnabled });
  const s = await auth().catch(() => null);
  const pid = (s as unknown as { pid?: string } | null)?.pid ?? null;
  return NextResponse.json({
    google: googleEnabled,
    email: emailEnabled,
    reset: supabaseEnabled, // forgot-password and confirmation emails need Supabase
    coop: coopEnabled,
    user: s?.user && pid ? { pid, name: s.user.name?.split(" ")[0] ?? null, image: s.user.image ?? null } : null,
  });
}
