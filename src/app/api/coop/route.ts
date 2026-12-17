import { NextResponse, after } from "next/server";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { auth, authEnabled } from "@/auth";
import { playTurn, refereeWord, rerollBossWord, safeLetter, safeRule } from "@/lib/boss";
import { isRealWord } from "@/lib/words";
import { suggestWord } from "@/lib/suggest";
import { addRule, chainDamage, checkPlayerWord, fairRules, hitOf, needLetterOf, nextLetter, normalize } from "@/lib/rules";
import { recordMatch, relayerEnabled } from "@/lib/relayer";
import { addChat, cleanChat, getChat, CHAIN_ONCHAIN_MAX, COOP_BOSS_HP, COOP_HEARTS, COOP_MAX, COOP_TURN_MS, VS_HEARTS, VS_MAX, coopHearts, VS_TURN_MS, aliveIdx, vsAdvance, vsDamage, applyTimeouts, coopEnabled, getRoom, putRoom, withLock, type Room } from "@/lib/rooms";

export const maxDuration = 60;

const LETTERS = "abcdefghilmnoprstw";
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const Body = z.object({
  action: z.enum(["create", "join", "start", "word", "leave", "again", "chat"]),
  text: z.string().max(400).optional(),
  code: z.string().max(8).optional(),
  pid: z.string().max(100).optional(),
  name: z.string().max(40).optional(),
  word: z.string().max(40).optional(),
  mode: z.enum(["coop", "versus"]).optional(),
});

const cleanName = (n?: string) => (n ?? "").replace(/[^\w .-]/g, "").trim().slice(0, 16) || "Player";

function view(room: Room, pid: string) {
  const me = room.players.findIndex((p) => p.pid === pid);
  return {
    mode: room.mode ?? "coop",
    hp: room.hp ?? [],
    winner: room.winner ?? null,
    code: room.code,
    letter: room.letter,
    players: room.players.map((p) => p.name),
    me,
    phase: room.phase,
    chain: room.chain,
    lastBy: room.lastBy,
    rules: room.rules,
    hearts: room.hearts,
    maxHearts: room.mode === "versus" ? COOP_HEARTS : coopHearts(room.players.length),
    bossHp: Math.max(0, COOP_BOSS_HP - chainDamage(room.chain)),
    maxBossHp: COOP_BOSS_HP,
    turn: room.turn,
    msLeft: Math.max(0, room.deadline - Date.now()),
    taunt: room.taunt,
    event: room.event,
    miss: room.miss && Date.now() - room.miss.at < 8000 ? { id: room.miss.id, by: room.miss.by, word: room.miss.word, reason: room.miss.reason, suggest: room.miss.suggest ?? null } : null,
    tx: room.tx ?? null,
    saving: !!room.saving,
    v: room.v,
  };
}

async function resolvePid(bodyPid?: string) {
  if (authEnabled) {
    const s = await auth().catch(() => null);
    const p = (s as unknown as { pid?: string } | null)?.pid;
    if (p) return p;
  }
  return bodyPid && /^guest:[\w-]{6,80}$/.test(bodyPid) ? bodyPid : null;
}

/** After someone is hit: give the next player a fresh start letter, keeping the chain valid. */
function freshLetter(room: Room) {
  if (room.phase !== "playing") return;
  if (room.chain.length === 0) {
    room.letter = safeLetter(room.rules, new Set(), room.letter);
    return;
  }
  if (room.mode === "versus") {
    const need = nextLetter(room.chain[room.chain.length - 1]);
    const w = refereeWord(need, room.chain, room.rules);
    if (w) {
      room.chain = [...room.chain, w];
      room.lastBy = [...room.lastBy, null];
      room.rules = fairRules(room.rules, nextLetter(w));
      room.taunt = `Fresh start: ${w.toUpperCase()}`;
    }
    return;
  }
  // co-op: last entry is the golem's word -> swap it
  if (room.lastBy[room.lastBy.length - 1] === null) {
    const w = rerollBossWord(room.chain, room.rules);
    if (w) {
      room.chain = [...room.chain.slice(0, -1), w];
      room.rules = fairRules(room.rules, nextLetter(w));
      room.taunt = `Too slow! Try this one: ${w.toUpperCase()}`;
    }
  }
}

function noteMiss(room: Room, by: number, word: string, reason: string, suggest?: string | null) {
  if (!word) return;
  room.miss = { id: (room.miss?.id ?? 0) + 1, by, word: word.slice(0, 24), reason: reason.slice(0, 60), ...(suggest ? { suggest } : {}), at: Date.now() };
}

function finish(room: Room) {
  if (!relayerEnabled || room.tx !== undefined) return;
  room.saving = true;
  room.tx = null;
  const who = room.mode === "versus" && room.winner != null ? room.players[room.winner] : room.players[0];
  if (room.chain.length === 0) {
    room.tx = null;
    room.saving = false;
    return;
  }
  // The contract accepts at most 60 words: a long game from a big room records its last 60 (a valid chain on its own).
  const chain = room.chain.length > CHAIN_ONCHAIN_MAX ? room.chain.slice(-CHAIN_ONCHAIN_MAX) : room.chain;
  const letter = chain === room.chain ? room.letter : chain[0][0];
  const snapshot = { code: room.code, host: who, names: room.players.map((p) => p.name), letter, chain };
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
  if (applyTimeouts(room, Date.now(), freshLetter)) {
    const r = await withLock(code, async () => {
      const fresh = await getRoom(code);
      if (!fresh) return null;
      if (applyTimeouts(fresh, Date.now(), freshLetter)) {
        if (fresh.phase === "lost") finish(fresh);
        await putRoom(fresh);
      }
      return fresh;
    });
    if (r && r !== "busy") return NextResponse.json({ room: view(r, pid), chat: await getChat(code) });
  }
  return NextResponse.json({ room: view(room, pid), chat: await getChat(code) });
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
    const versus = b.mode === "versus";
    const room: Room = {
      mode: versus ? "versus" : "coop",
      hp: versus ? [VS_HEARTS] : undefined,
      winner: null,
      code,
      letter: LETTERS[randomInt(LETTERS.length)],
      players: [{ pid, name: cleanName(b.name) }],
      phase: "lobby",
      chain: [],
      rules: [],
      hearts: COOP_HEARTS,
      turn: 0,
      deadline: 0,
      taunt: versus ? "Last word standing wins. I'll keep adding rules." : "Two of you? I'll ban twice the letters.",
      lastBy: [],
      event: { id: 0, kind: "info", text: "" },
      v: 0,
    };
    await putRoom(room);
    return NextResponse.json({ room: view(room, pid) });
  }

  const code = (b.code ?? "").toUpperCase();
  if (b.action === "chat") {
    const room = await getRoom(code);
    if (!room) return NextResponse.json({ error: "Room not found" }, { status: 404 });
    const me = room.players.findIndex((p) => p.pid === pid);
    if (me < 0) return NextResponse.json({ error: "Not in this room" }, { status: 403 });
    const text = cleanChat(b.text ?? "");
    if (!text) return NextResponse.json({ error: "Empty message" }, { status: 400 });
    const r = await addChat(code, me, room.players[me].name, text);
    if (r === "busy") return NextResponse.json({ error: "Busy, try again" }, { status: 429 });
    if (r === "slow") return NextResponse.json({ error: "Slow down a little" }, { status: 429 });
    return NextResponse.json({ chat: r });
  }
  const res = await withLock(code, async () => {
    const room = await getRoom(code);
    if (!room) return { error: "Room not found", status: 404 };
    applyTimeouts(room, Date.now(), freshLetter);
    const me = room.players.findIndex((p) => p.pid === pid);

    if (b.action === "join") {
      if (me < 0) {
        if (room.players.length >= (room.mode === "versus" ? VS_MAX : COOP_MAX)) return { error: "Room is full", status: 409 };
        if (room.phase !== "lobby") return { error: "Match already started", status: 409 };
        room.players.push({ pid, name: cleanName(b.name) });
        if (room.mode === "versus") room.hp = [...(room.hp ?? []), VS_HEARTS];
        room.event = { id: room.event.id + 1, kind: "info", text: `${cleanName(b.name)} joined!` };
      }
    } else if (b.action === "start") {
      if (me !== 0) return { error: "Only the host can start", status: 403 };
      if (room.players.length < 2) return { error: "Waiting for a teammate", status: 409 };
      if (room.phase === "lobby") {
        room.phase = "playing";
        room.turn = 0;
        if (room.mode !== "versus") room.hearts = coopHearts(room.players.length);
        room.deadline = Date.now() + (room.mode === "versus" ? VS_TURN_MS : COOP_TURN_MS) + 1500;
        room.event = { id: room.event.id + 1, kind: "info", text: "FIGHT!" };
      }
    } else if (b.action === "word") {
      if (room.phase !== "playing") return { error: "Match is not running", status: 409 };
      if (me !== room.turn) return { error: "Not your turn", status: 409 };
      if (room.mode === "versus") {
        const word = normalize(b.word ?? "");
        const need = needLetterOf(room.chain, room.letter);
        const why = checkPlayerWord(word, need, room.chain, room.rules) ?? ((await isRealWord(word)).ok ? null : "Not in dictionary");
        if (why) {
          noteMiss(room, me, word, why, why === "Not in dictionary" ? suggestWord(word, need, room.chain, room.rules) : null);
          if (vsDamage(room, me, `missed (${why})`)) finish(room);
          else freshLetter(room);
        } else {
          room.chain = [...room.chain, word];
          room.lastBy = [...room.lastBy, me];
          room.event = { id: room.event.id + 1, kind: "hit", text: `✓ ${word}` };
          // the rolled next letter must never be banned by a curse
          room.rules = fairRules(room.rules, nextLetter(word));
          // the golem referee adds a new ban every 4 words
          if (room.chain.length % 4 === 0) {
            const r = safeRule(nextLetter(word), new Set(room.chain), room.rules, Math.ceil(room.chain.length / 2));
            if (r) {
              room.rules = addRule(room.rules, r);
              room.taunt = "New curse! Feel the pressure.";
              room.deadline += 2500; // time for the big curse announcement
            }
          }
          if (vsAdvance(room)) finish(room);
        }
        await putRoom(room);
        return { room };
      }
      const t = await playTurn(room.letter, room.chain, b.word ?? "", room.rules, COOP_BOSS_HP);
      if (!t.ok) {
        // co-op: no penalty, but the whole room sees the miss
        noteMiss(room, me, normalize(b.word ?? ""), t.reason ?? "Not accepted", t.suggest);
        await putRoom(room);
        return { error: t.suggest ? `${t.reason} · did you mean "${t.suggest}"?` : t.reason, status: 200, soft: true };
      }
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
        const newCurse = t.rules.length > 0 && JSON.stringify(t.rules) !== JSON.stringify(room.rules) && !!t.rule;
        room.rules = t.rules;
        room.taunt = t.taunt;
        room.turn = (room.turn + 1) % room.players.length;
        room.deadline = Date.now() + COOP_TURN_MS + (newCurse ? 2500 : 0);
      }
    } else if (b.action === "again") {
      // Play again: same room, same players, back to the lobby (no new code needed)
      if (me < 0) return { error: "Not in this room", status: 403 };
      if (room.phase === "won" || room.phase === "lost" || room.phase === "over") {
        room.phase = "lobby";
        room.chain = [];
        room.lastBy = [];
        room.rules = [];
        room.hearts = COOP_HEARTS;
        if (room.mode === "versus") room.hp = room.players.map(() => VS_HEARTS);
        room.winner = null;
        room.turn = 0;
        room.deadline = 0;
        room.tx = null;
        room.saving = false;
        room.letter = LETTERS[randomInt(LETTERS.length)];
        room.taunt = room.mode === "versus" ? "Rematch! Last word standing wins." : "Back for more? I'm ready.";
        room.event = { id: room.event.id + 1, kind: "info", text: `${room.players[me]?.name ?? "Someone"} wants a rematch!` };
      }
    } else if (b.action === "leave") {
      if (room.phase === "playing" && room.mode === "versus") {
        room.hp![me] = 0;
        if (me === room.turn ? vsAdvance(room) : aliveIdx(room).length <= 1 && vsAdvance(room)) finish(room);
      } else if (room.phase === "playing") {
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
