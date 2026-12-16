import "server-only";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { redis } from "@/lib/rooms";

// Email + password accounts. Preferred: Supabase Auth (it hashes passwords; no emails are sent when
// "Confirm email" is off). Fallback: Redis with a salted scrypt hash. We never store plain passwords.
const SB_URL = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
export const supabaseEnabled = !!(SB_URL && SB_KEY);
export const emailEnabled = supabaseEnabled || !!redis;

async function sb(path: string, body: unknown, opts: { method?: string; bearer?: string } = {}): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const r = await fetch(`${SB_URL}/auth/v1/${path}`, {
    method: opts.method ?? "POST",
    headers: { apikey: SB_KEY, "content-type": "application/json", ...(opts.bearer ? { authorization: `Bearer ${opts.bearer}` } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  return { ok: r.ok, data: (await r.json().catch(() => ({}))) as Record<string, unknown> };
}
const sbUser = (d: Record<string, unknown>) => (d.user ?? d) as { id?: string; user_metadata?: { name?: string } };

const norm = (e: string) => e.trim().toLowerCase();
const idOf = (email: string) => createHash("sha256").update(norm(email)).digest("hex").slice(0, 32);
const key = (email: string) => `wca:acct:${idOf(email)}`;
type Acct = { s: string; h: string; name: string; pid: string; at: number };

export function validEmail(e: string) {
  return /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i.test(e.trim());
}

const hash = (pw: string, salt: string) => scryptSync(pw, Buffer.from(salt, "hex"), 64).toString("hex");

export async function createAccount(email: string, password: string, name: string, redirectTo?: string): Promise<{ pid: string; name: string; confirm?: boolean } | { error: string }> {
  if (!validEmail(email)) return { error: "Enter a valid email" };
  if (password.length < 6 || password.length > 100) return { error: "Password must be 6–100 characters" };
  const clean = name.replace(/[^\w .-]/g, "").slice(0, 16) || "Player";
  if (supabaseEnabled) {
    const r = await sb(`signup${redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : ""}`, { email: norm(email), password, data: { name: clean } });
    const u = sbUser(r.data);
    if (!r.ok || !u.id) {
      const msg = String(r.data.msg ?? r.data.error_description ?? r.data.message ?? "");
      return { error: /registered|exists/i.test(msg) ? "This email already has an account. Sign in instead." : msg || "Could not create the account" };
    }
    // Supabase returns a fake user (no identities) for an existing email when confirmations are on
    if (Array.isArray((u as { identities?: unknown[] }).identities) && (u as { identities: unknown[] }).identities.length === 0)
      return { error: "This email already has an account. Sign in instead." };
    // no session in the reply = Supabase "Confirm email" is on: the player must click the link first
    return { pid: `email:${u.id}`, name: clean, confirm: !r.data.access_token };
  }
  if (!redis) return { error: "Email sign-in is not available" };
  const k = key(email);
  if (await redis.get(k)) return { error: "This email already has an account. Sign in instead." };
  const s = randomBytes(16).toString("hex");
  const acct: Acct = { s, h: hash(password, s), name: clean, pid: `email:${idOf(email)}`, at: Date.now() };
  const ok = await redis.set(k, acct, { nx: true });
  if (!ok) return { error: "This email already has an account. Sign in instead." };
  return { pid: acct.pid, name: acct.name };
}

export async function verifyAccount(email: string, password: string): Promise<{ pid: string; name: string } | null> {
  if (!validEmail(email)) return null;
  if (supabaseEnabled) {
    const r = await sb("token?grant_type=password", { email: norm(email), password });
    const u = sbUser(r.data);
    if (!r.ok || !u.id) return null;
    return { pid: `email:${u.id}`, name: (u.user_metadata?.name ?? "Player").slice(0, 16) };
  }
  if (!redis) return null;
  const a = await redis.get<Acct>(key(email));
  if (!a?.h) return null;
  const got = Buffer.from(hash(password, a.s), "hex");
  const want = Buffer.from(a.h, "hex");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  return { pid: a.pid, name: a.name };
}

/** Supabase only: email a password-reset link, or resend the sign-up confirmation. Always "ok" so nobody can probe which emails exist. */
export async function sendAccountEmail(kind: "recover" | "resend", email: string, redirectTo: string) {
  if (!supabaseEnabled || !validEmail(email)) return;
  const q = `?redirect_to=${encodeURIComponent(redirectTo)}`;
  const r = kind === "recover" ? await sb(`recover${q}`, { email: norm(email) }) : await sb(`resend${q}`, { type: "signup", email: norm(email) });
  if (!r.ok) console.warn("account email failed:", kind, String(r.data.msg ?? r.data.error_code ?? r.data.message ?? "").slice(0, 120));
}

/** Supabase only: set a new password with the access token from a recovery link. */
export async function setNewPassword(accessToken: string, password: string): Promise<{ ok: true } | { error: string }> {
  if (!supabaseEnabled) return { error: "Password reset is not available" };
  if (password.length < 6 || password.length > 100) return { error: "Password must be 6–100 characters" };
  const r = await sb("user", { password }, { method: "PUT", bearer: accessToken });
  if (r.ok) return { ok: true };
  const msg = String(r.data.msg ?? r.data.error_description ?? r.data.message ?? "");
  return { error: /expired|invalid|jwt/i.test(msg) ? "This link has expired. Ask for a new one." : msg || "Could not change the password" };
}
