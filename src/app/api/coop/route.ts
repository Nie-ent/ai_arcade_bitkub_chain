import { NextResponse, after } from "next/server";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { auth, googleEnabled } from "@/auth";
import { playTurn } from "@/lib/boss";
import { chainDamage, hitOf } from "@/lib/rules";
import { recordMatch, relayerEnabled } from "@/lib/relayer";
import { COOP_BOSS_HP, COOP_HEARTS, COOP_TURN_MS, applyTimeouts, coopEnabled, getRoom, putRoom, withLock, type Room } from "@/lib/rooms";

export const maxDuration = 60;

const LETTERS = "abcdefghilmnoprstw";
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const Body = z.object({
  action: z.enum(["create", "join", "start", "word", "leave"]),
  code: z.string().max(8).optional(),
  pid: z.string().max(100).optional(),
  name: z.string().max(40).optional(),
  word: z.string().max(40).optional(),
});

const cleanName = (n?: string) => (n ?? "").replace(/[^\w .-]/g, "").trim().slice(0, 16) || "Player";

function view(room: Room, pid: string) {
  const me = room.players.findIndex((p) => p.pid === pid);
  return {
    code: room.code,
    letter: room.letter,
    players: room.players.map((p) => p.name),
    me,
    phase: room.phase,
    chain: room.chain,
    lastBy: room.lastBy,
    rules: room.rules,
    hearts: room.hearts,
    maxHearts: COOP_HEARTS,
    bossHp: Math.max(0, COOP_BOSS_HP - chainDamage(room.chain)),
    maxBossHp: COOP_BOSS_HP,
    turn: room.turn,
    msLeft: Math.max(0, room.deadline - Date.now()),
    taunt: room.taunt,
    event: room.event,
    tx: room.tx ?? null,
    saving: !!room.saving,
    v: room.v,
  };
}

async function resolvePid(bodyPid?: string) {
  if (googleEnabled) {
    const s = await auth().catch(() => null);
    const p = (s as unknown as { pid?: string } | null)?.pid;
    if (p) return p;
  }
  return bodyPid && /^guest:[\w-]{6,80}$/.test(bodyPid) ? bodyPid : null;
}

function finish(room: Room) {
  if (!relayerEnabled || room.tx !== undefined) return;
  room.saving = true;
  room.tx = null;
  const snapshot = { code: room.code, host: room.players[0], names: room.players.map((p) => p.name), letter: room.letter, chain: room.chain };
  after(async () => {
    let tx: string | null = null;
    try {
      const r = await recordMatch(snapshot.host.pid, `${snapshot.names.join("+")}`.slice(0, 24), snapshot.letter, snapshot.chain);
      tx = r.hash;
    } catch (e) {
      console.warn("coop save failed", (e as Error).message);
    }
    await withLock(snapshot.code, async () => {
      const r = await getRoom(snapshot.code);
      if (!r) return;
      r.tx = tx;
      r.saving = false;
      await putRoom(r);
    });
  });
}

export async function GET(req: Request) {
  if (!coopEnabled) return NextResponse.json({ error: "co-op disabled" }, { status: 503 });
  const sp = new URL(req.url).searchParams;
  const code = (sp.get("code") ?? "").toUpperCase();
  const pid = (await resolvePid(sp.get("pid") ?? undefined)) ?? "";
  const room = await getRoom(code);
  if (!room) return NextResponse.json({ error: "Room not found" }, { status: 404 });
  if (applyTimeouts(room)) {
    const r = await withLock(code, async () => {
      const fresh = await getRoom(code);
      if (!fresh) return null;
      if (applyTimeouts(fresh)) {
        if (fresh.phase === "lost") finish(fresh);
        await putRoom(fresh);
      }
      return fresh;
    });
    if (r && r !== "busy") return NextResponse.json({ room: view(r, pid) });
  }
  return NextResponse.json({ room: view(room, pid) });
}

export async function POST(req: Request) {
  if (!coopEnabled) return NextResponse.json({ error: "co-op disabled" }, { status: 503 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const b = parsed.data;
  const pid = await resolvePid(b.pid);
  if (!pid) return NextResponse.json({ error: "Missing player id" }, { status: 400 });

  if (b.action === "create") {
    let code = "";
    for (let i = 0; i < 5; i++) {
      code = Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
      if (!(await getRoom(code))) break;
    }
    const room: Room = {
      code,
      letter: LETTERS[randomInt(LETTERS.length)],
      players: [{ pid, name: cleanName(b.name) }],
      phase: "lobby",
      chain: [],
      rules: [],
      hearts: COOP_HEARTS,
      turn: 0,
      deadline: 0,
      taunt: "Two of you? I'll ban twice the letters.",
      lastBy: [],
      event: { id: 0, kind: "info", text: "" },
      v: 0,
    };
    await putRoom(room);
    return NextResponse.json({ room: view(room, pid) });
  }

  const code = (b.code ?? "").toUpperCase();
  const res = await withLock(code, async () => {
    const room = await getRoom(code);
    if (!room) return { error: "Room not found", status: 404 };
    applyTimeouts(room);
    const me = room.players.findIndex((p) => p.pid === pid);

    if (b.action === "join") {
      if (me < 0) {
        if (room.players.length >= 2) return { error: "Room is full", status: 409 };
        if (room.phase !== "lobby") return { error: "Match already started", status: 409 };
        room.players.push({ pid, name: cleanName(b.name) });
        room.event = { id: room.event.id + 1, kind: "info", text: `${cleanName(b.name)} joined!` };
      }
    } else if (b.action === "start") {
      if (me !== 0) return { error: "Only the host can start", status: 403 };
      if (room.players.length < 2) return { error: "Waiting for a teammate", status: 409 };
      if (room.phase === "lobby") {
        room.phase = "playing";
        room.turn = 0;
        room.deadline = Date.now() + COOP_TURN_MS + 1500;
        room.event = { id: room.event.id + 1, kind: "info", text: "FIGHT!" };
      }
    } else if (b.action === "word") {
      if (room.phase !== "playing") return { error: "Match is not running", status: 409 };
      if (me !== room.turn) return { error: "Not your turn", status: 409 };
      const t = await playTurn(room.letter, room.chain, b.word ?? "", room.rules, COOP_BOSS_HP);
      if (!t.ok) return { error: t.reason, status: 200, soft: true };
      const word = (b.word ?? "").trim().toLowerCase();
      const k = Math.floor(room.chain.length / 2);
      const h = hitOf(word, k);
      room.chain = [...room.chain, word];
      room.lastBy = [...room.lastBy, me];
      const tags = [h.crit && "CRIT", h.lucky && "LUCKY", h.combo && "COMBO"].filter(Boolean).join(" ");
      room.event = { id: room.event.id + 1, kind: "hit", text: `-${h.dmg}${tags ? " " + tags : ""}` };
      if (t.defeated) {
        room.phase = "won";
        room.taunt = t.reason ?? "Impossible... defeated by teamwork!";
        finish(room);
      } else {
        room.chain = [...room.chain, t.bossWord];
        room.lastBy = [...room.lastBy, null];
        room.rules = t.rules;
        room.taunt = t.taunt;
        room.turn = (room.turn + 1) % room.players.length;
        room.deadline = Date.now() + COOP_TURN_MS;
      }
    } else if (b.action === "leave") {
      if (room.phase === "playing") {
        room.phase = "lost";
        room.taunt = `${room.players[me]?.name ?? "Someone"} fled the arena!`;
        finish(room);
      }
    }
    await putRoom(room);
    return { room };
  });
  if (res === "busy") return NextResponse.json({ error: "Busy, try again" }, { status: 429 });
  if ("error" in res) return NextResponse.json({ error: res.error, soft: res.soft ?? false }, { status: res.status });
  return NextResponse.json({ room: view(res.room, pid) });
}
