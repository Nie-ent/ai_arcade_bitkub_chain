import "server-only";
import { Redis } from "@upstash/redis";
import { createClient } from "redis";
import type { Rule } from "@/lib/rules";

export const COOP_BOSS_HP = 20;
export const COOP_HEARTS = 3;
export const COOP_TURN_MS = 25_000;
export const VS_TURN_MS = 20_000;
export const VS_HEARTS = 3;
export const VS_MAX = 9;
export const COOP_MAX = 9;
/** Shared co-op hearts: 3 for two players, +1 for every two extra players (max 6). */
export const coopHearts = (players: number) => Math.min(6, 3 + Math.floor(Math.max(0, players - 2) / 2));
export const CHAIN_ONCHAIN_MAX = 60; // must match WordChainArena.MAX_WORDS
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
  /** the last rejected word, shown to the whole room */
  miss?: { id: number; by: number; word: string; reason: string; suggest?: string; at: number };
  tx?: string | null;
  saving?: boolean;
  v: number;
};

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const tcpUrl = process.env.REDIS_URL || process.env.KV_URL;

/** Minimal KV interface over Upstash REST or a plain Redis TCP URL (Vercel Marketplace gives REDIS_URL). */
type KV = {
  get<T>(k: string): Promise<T | null>;
  set(k: string, v: unknown, o?: { ex?: number; px?: number; nx?: boolean }): Promise<boolean>;
  del(k: string): Promise<void>;
};

function makeKV(): KV | null {
  if (url && token) {
    const r = new Redis({ url, token });
    return {
      get: (k) => r.get(k),
      set: async (k, v, o) => {
        const opts = o?.nx ? (o.px ? { nx: true as const, px: o.px } : { nx: true as const, ex: o.ex ?? 60 }) : o?.px ? { px: o.px } : o?.ex ? { ex: o.ex } : undefined;
        return (await r.set(k, v, opts as never)) !== null;
      },
      del: async (k) => {
        await r.del(k);
      },
    };
  }
  if (tcpUrl) {
    const g = globalThis as unknown as { __wcaRedis?: ReturnType<typeof createClient> };
    const client = (g.__wcaRedis ??= createClient({ url: tcpUrl }));
    client.on("error", (e) => console.warn("redis error", (e as Error).message));
    let ready: Promise<unknown> | null = null;
    const conn = async () => {
      if (!client.isOpen) ready ??= client.connect().catch((e) => ((ready = null), Promise.reject(e)));
      await ready;
      return client;
    };
    return {
      get: async (k) => {
        const s = await (await conn()).get(k);
        if (s == null) return null;
        try {
          return JSON.parse(String(s));
        } catch {
          return s as never;
        }
      },
      set: async (k, v, o) => {
        const opts: Record<string, unknown> = {};
        if (o?.ex) opts.EX = o.ex;
        if (o?.px) opts.PX = o.px;
        if (o?.nx) opts.NX = true;
        const r = await (await conn()).set(k, JSON.stringify(v), opts);
        return r === "OK";
      },
      del: async (k) => {
        await (await conn()).del(k);
      },
    };
  }
  return null;
}

export const redis = makeKV();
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
export function applyTimeouts(room: Room, now = Date.now(), onHit?: (room: Room) => void): boolean {
  let changed = false;
  if (room.mode === "versus") {
    while (room.phase === "playing" && now > room.deadline) {
      changed = true;
      const late = room.deadline;
      if (vsDamage(room, room.turn, "ran out of time!")) break;
      onHit?.(room);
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
    onHit?.(room);
    room.deadline += COOP_TURN_MS;
  }
  return changed;
}

/** Room chat, kept apart from the room (own key and lock) so chatting never blocks a turn. */
export type ChatMsg = { id: number; by: number; name: string; text: string; at: number };
const CHAT_MAX = 40;
const chatKey = (code: string) => `wca:chat:${code}`;

export async function getChat(code: string): Promise<ChatMsg[]> {
  if (redis) return (await redis.get<ChatMsg[]>(chatKey(code))) ?? [];
  const s = mem.get(chatKey(code));
  return s ? (JSON.parse(s) as ChatMsg[]) : [];
}

export const cleanChat = (t: string) =>
  t
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);

/** Adds a message; "slow" when the same player sent one under a second ago. */
export async function addChat(code: string, by: number, name: string, text: string): Promise<ChatMsg[] | "busy" | "slow"> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await withLock(`chat:${code}`, async () => {
      const list = await getChat(code);
      const now = Date.now();
      const mine = list.filter((m) => m.by === by).at(-1);
      if (mine && now - mine.at < 1000) return "slow" as const;
      const next = [...list, { id: (list.at(-1)?.id ?? 0) + 1, by, name, text, at: now }].slice(-CHAT_MAX);
      if (redis) await redis.set(chatKey(code), next, { ex: TTL_S });
      else mem.set(chatKey(code), JSON.stringify(next));
      return next;
    });
    if (r !== "busy") return r;
    await new Promise((res) => setTimeout(res, 80 + attempt * 60));
  }
  return "busy";
}
