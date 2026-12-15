import "server-only";
import { Redis } from "@upstash/redis";
import type { Rule } from "@/lib/rules";

export const COOP_BOSS_HP = 20;
export const COOP_HEARTS = 3;
export const COOP_TURN_MS = 25_000;
export const VS_TURN_MS = 20_000;
export const VS_HEARTS = 3;
export const VS_MAX = 6;
const TTL_S = 2 * 60 * 60;

export type CoopPlayer = { pid: string; name: string };
export type Room = {
  mode?: "coop" | "versus";
  hp?: number[]; // versus: hearts per player
  winner?: number | null;
  code: string;
  letter: string;
  players: CoopPlayer[]; // [host, guest]
  phase: "lobby" | "playing" | "won" | "lost" | "over";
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

export const aliveIdx = (room: Room) => room.players.map((_, i) => i).filter((i) => (room.hp?.[i] ?? 0) > 0);

/** Versus: one player loses a heart; returns true if the match ended. */
export function vsDamage(room: Room, who: number, why: string): boolean {
  const hp = room.hp!;
  hp[who] = Math.max(0, hp[who] - 1);
  const name = room.players[who]?.name ?? "Player";
  room.event = { id: room.event.id + 1, kind: "hurt", text: hp[who] === 0 ? `💀 ${name} is OUT!` : `${name} ${why} -1 ❤` };
  return vsAdvance(room);
}

/** Versus: pass the turn to the next living player; ends the match when one is left. */
export function vsAdvance(room: Room): boolean {
  const alive = aliveIdx(room);
  if (alive.length <= 1) {
    room.phase = "over";
    room.winner = alive[0] ?? null;
    return true;
  }
  let t = room.turn;
  for (let i = 0; i < room.players.length; i++) {
    t = (t + 1) % room.players.length;
    if ((room.hp?.[t] ?? 0) > 0) break;
  }
  room.turn = t;
  room.deadline = Date.now() + VS_TURN_MS;
  return false;
}

/** Apply any turn timeouts that have passed. Returns true if the room changed. */
export function applyTimeouts(room: Room, now = Date.now()): boolean {
  let changed = false;
  if (room.mode === "versus") {
    while (room.phase === "playing" && now > room.deadline) {
      changed = true;
      const late = room.deadline;
      if (vsDamage(room, room.turn, "ran out of time!")) break;
      room.deadline = late + VS_TURN_MS;
    }
    return changed;
  }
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
