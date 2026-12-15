import "server-only";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { redis } from "@/lib/rooms";

// Email + password accounts stored in Redis. Only a salted scrypt hash is kept, never the password.
export const emailEnabled = !!redis;

const norm = (e: string) => e.trim().toLowerCase();
const idOf = (email: string) => createHash("sha256").update(norm(email)).digest("hex").slice(0, 32);
const key = (email: string) => `wca:acct:${idOf(email)}`;
type Acct = { s: string; h: string; name: string; pid: string; at: number };

export function validEmail(e: string) {
  return /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i.test(e.trim());
}

const hash = (pw: string, salt: string) => scryptSync(pw, Buffer.from(salt, "hex"), 64).toString("hex");

export async function createAccount(email: string, password: string, name: string): Promise<{ pid: string; name: string } | { error: string }> {
  if (!redis) return { error: "Email sign-in is not available" };
  if (!validEmail(email)) return { error: "Enter a valid email" };
  if (password.length < 6 || password.length > 100) return { error: "Password must be 6–100 characters" };
  const k = key(email);
  if (await redis.get(k)) return { error: "This email already has an account. Sign in instead." };
  const s = randomBytes(16).toString("hex");
  const acct: Acct = { s, h: hash(password, s), name: name.replace(/[^\w .-]/g, "").slice(0, 16) || "Player", pid: `email:${idOf(email)}`, at: Date.now() };
  const ok = await redis.set(k, acct, { nx: true });
  if (!ok) return { error: "This email already has an account. Sign in instead." };
  return { pid: acct.pid, name: acct.name };
}

export async function verifyAccount(email: string, password: string): Promise<{ pid: string; name: string } | null> {
  if (!redis || !validEmail(email)) return null;
  const a = await redis.get<Acct>(key(email));
  if (!a?.h) return null;
  const got = Buffer.from(hash(password, a.s), "hex");
  const want = Buffer.from(a.h, "hex");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  return { pid: a.pid, name: a.name };
}
