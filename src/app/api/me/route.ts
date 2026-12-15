import { NextResponse } from "next/server";
import { auth, googleEnabled } from "@/auth";

export async function GET() {
  if (!googleEnabled) return NextResponse.json({ google: false, user: null });
  const s = await auth().catch(() => null);
  const pid = (s as unknown as { pid?: string } | null)?.pid ?? null;
  return NextResponse.json({
    google: true,
    user: s?.user && pid ? { pid, name: s.user.name?.split(" ")[0] ?? null, image: s.user.image ?? null } : null,
  });
}
