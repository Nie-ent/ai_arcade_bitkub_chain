import "server-only";
import { Redis } from "@upstash/redis";
import type { Rule } from "@/lib/rules";

export const COOP_BOSS_HP = 20;
export const COOP_HEARTS = 3;
export const COOP_TURN_MS = 25_000;
const TTL_S = 2 * 60 * 60;

export type CoopPlayer = { pid: string; name: string };
export type Room = {
  code: string;
  letter: string;
  players: CoopPlayer[]; // [host, guest]
  phase: "lobby" | "playing" | "won" | "lost";
  chain: string[];
  rules: Rule[];
  hearts: number;
  turn: number; // index into players whose word is next
  deadline: number;
  taunt: string;
  lastBy: (number | null)[]; // who played each chain entry (null = boss)
  event: { id: number; kind: "hit" | "hurt" | "info"; text: string };
  tx?: string | null;
  saving?: boolean;
  v: number;
};

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
export const redis = url && token ? new Redis({ url, token }) : null;
// Without Redis co-op works only on a single local server (dev). On Vercel it stays hidden.
export const coopEnabled = !!redis || process.env.NODE_ENV === "development";
const mem = new Map<string, string>();

const key = (code: string) => `wca:room:${code}`;

export async function getRoom(code: string): Promise<Room | null> {
  if (redis) return (await redis.get<Room>(key(code))) ?? null;
  const s = mem.get(key(code));
  return s ? (JSON.parse(s) as Room) : null;
}

export async function putRoom(room: Room) {
  room.v++;
  if (redis) await redis.set(key(room.code), room, { ex: TTL_S });
  else mem.set(key(room.code), JSON.stringify(room));
}

/** Short exclusive lock so two requests can't play the same turn. */
export async function withLock<T>(code: string, fn: () => Promise<T>): Promise<T | "busy"> {
  const k = `wca:lock:${code}`;
  if (redis) {
    const ok = await redis.set(k, "1", { nx: true, px: 9000 });
    if (!ok) return "busy";
    try {
      return await fn();
    } finally {
      await redis.del(k);
    }
  }
  if (mem.has(k)) return "busy";
  mem.set(k, "1");
  try {
    return await fn();
  } finally {
    mem.delete(k);
  }
}

/** Apply any turn timeouts that have passed. Returns true if the room changed. */
export function applyTimeouts(room: Room, now = Date.now()): boolean {
  let changed = false;
  while (room.phase === "playing" && now > room.deadline) {
    room.hearts -= 1;
    changed = true;
    const who = room.players[room.turn]?.name ?? "Player";
    room.event = { id: room.event.id + 1, kind: "hurt", text: `⏰ ${who} ran out of time! -1 ❤` };
    if (room.hearts <= 0) {
      room.phase = "lost";
      break;
    }
    room.turn = (room.turn + 1) % room.players.length;
    room.deadline += COOP_TURN_MS;
  }
  return changed;
}
