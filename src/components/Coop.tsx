"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { needLetterOf, ruleText, type Rule } from "@/lib/rules";
import { addWords } from "@/lib/vocab";
import { sfx, stopSfx } from "@/lib/sound";
import { RoomChat, type ChatMsg } from "@/components/RoomChat";
import { TapWord } from "@/components/TapWord";
import { CurseBanner } from "@/components/CurseBanner";
import { explorerTx } from "@/lib/useArena";
import BossAttack, { ATTACKS } from "@/components/BossAttack";

type RoomView = {
  mode: "coop" | "versus";
  hp: number[];
  winner: number | null;
  code: string;
  letter: string;
  players: string[];
  me: number;
  phase: "lobby" | "playing" | "won" | "lost" | "over";
  chain: string[];
  lastBy: (number | null)[];
  rules: Rule[];
  hearts: number;
  maxHearts: number;
  bossHp: number;
  maxBossHp: number;
  turn: number;
  msLeft: number;
  taunt: string;
  event: { id: number; kind: "hit" | "hurt" | "info"; text: string };
  miss: { id: number; by: number; word: string; reason: string; suggest: string | null } | null;
  tx: string | null;
  saving: boolean;
  v: number;
  at?: number;
};

const MAGES = ["/assets/mage.png", "/assets/mage-chrono.png", "/assets/mage-guardian.png", "/assets/mage-fortune.png", "/assets/mage.png", "/assets/mage-chrono.png"];
const CHAIN_ID = process.env.NEXT_PUBLIC_USE_TESTNET === "1" ? 25925 : 96;

export default function Coop({ pid, name, joinCode, onExit }: { pid: string; name: string; joinCode?: string; onExit: () => void }) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [code, setCode] = useState(joinCode ?? "");
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [fx, setFx] = useState<RoomView["event"] | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(0);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const lastChat = useRef(0);
  const applyChat = useCallback((c: ChatMsg[]) => {
    const top = c.at(-1)?.id ?? 0;
    if (top <= lastChat.current && c.length) return;
    lastChat.current = top;
    setChat(c);
  }, []);
  const lastEvent = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const lastMiss = useRef(-1);
  const apply = useCallback((r: RoomView) => {
    const at = Date.now();
    setRoom((old) => (old && old.v > r.v ? old : { ...r, at }));
    // sounds only for what happens while we watch (not the state we join into)
    const fresh = lastEvent.current > 0;
    const newMiss = !!r.miss && lastMiss.current >= 0 && r.miss.id > lastMiss.current;
    if (r.miss) lastMiss.current = Math.max(lastMiss.current, r.miss.id);
    else if (lastMiss.current < 0) lastMiss.current = 0;
    const newEvent = r.event.id > lastEvent.current;
    if (fresh && newEvent && r.event.kind === "hit") {
      stopSfx("countdown");
      sfx("correct");
    } else if (newMiss || (fresh && newEvent && r.event.kind === "hurt")) sfx("wrong");
    if (r.event.id > lastEvent.current) {
      lastEvent.current = r.event.id;
      if (r.event.text) {
        setFx(r.event);
        setTimeout(() => setFx((f) => (f?.id === r.event.id ? null : f)), 1200);
      }
    }
  }, []);

  const post = useCallback(
    async (body: Record<string, unknown>) => {
      const r = await fetch("/api/coop", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pid, name, ...body }),
      }).then((x) => x.json());
      if (r.room) {
        apply(r.room);
        setErr(null);
      } else setErr(r.error ?? "Something went wrong");
      return r;
    },
    [pid, name, apply],
  );

  // auto-join from link
  const joined = useRef(false);
  useEffect(() => {
    if (joinCode && !joined.current) {
      joined.current = true;
      void post({ action: "join", code: joinCode });
    }
  }, [joinCode, post]);

  // poll
  const roomCode = room?.code;
  const finished = room?.phase === "won" || room?.phase === "lost" || room?.phase === "over";
  const doneSaving = finished && !room?.saving;
  // keep polling after the end (slower) so a friend's "Play again" brings everyone back to the lobby
  useEffect(() => {
    if (!roomCode) return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/coop?code=${roomCode}&pid=${encodeURIComponent(pid)}`)
        .then((x) => x.json())
        .catch(() => null);
      if (r?.room) apply(r.room);
      if (Array.isArray(r?.chat)) applyChat(r.chat);
    }, doneSaving ? 3000 : 1000);
    return () => clearInterval(t);
  }, [roomCode, doneSaving, pid, apply, applyChat]);

  const sendChat = useCallback(
    async (text: string) => {
      if (!roomCode) return "Not in a room";
      const r = await fetch("/api/coop", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pid, name, action: "chat", code: roomCode, text }),
      })
        .then((x) => x.json())
        .catch(() => ({ error: "Network error" }));
      if (Array.isArray(r.chat)) applyChat(r.chat);
      return r.error ?? null;
    },
    [roomCode, pid, name, applyChat],
  );

  // big "NEW CURSE" announcement when a curse is added
  const [curse, setCurse] = useState<string | null>(null);
  const prevRules = useRef<string[]>([]);
  const rulesKey = JSON.stringify(room?.rules ?? []);
  useEffect(() => {
    const now = (JSON.parse(rulesKey) as Rule[]).map((r) => JSON.stringify(r));
    const added = now.filter((r) => !prevRules.current.includes(r));
    prevRules.current = now;
    if (!added.length) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot announcement on a server change
    setCurse(ruleText(JSON.parse(added[added.length - 1]) as Rule));
    const t = setTimeout(() => setCurse(null), 2300);
    return () => clearTimeout(t);
  }, [rulesKey]);

  // word book: record this game's words once it ends
  const recorded = useRef("");
  useEffect(() => {
    if (!finished || !room || !room.chain.length) return;
    const k = `${room.code}:${room.chain.join(",")}`;
    if (recorded.current === k) return;
    recorded.current = k;
    addWords(room.chain, (i) => room.lastBy[i] === room.me);
  }, [finished, room]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);

  const myTurn = room?.phase === "playing" && room.turn === room.me;
  useEffect(() => {
    const a = document.activeElement;
    const typingElsewhere = a instanceof HTMLInputElement && a !== inputRef.current && a.value !== "";
    if (myTurn && !typingElsewhere) inputRef.current?.focus({ preventScroll: true });
  }, [myTurn]);

  // ticking clock on my turn under 5 seconds; a jingle when the match ends
  const leftMs = room ? room.msLeft - Math.max(0, now - (room.at ?? now)) : 0;
  const lowTime = myTurn && leftMs > 0 && leftMs < 5000;
  useEffect(() => {
    if (lowTime) sfx("countdown");
    else stopSfx("countdown");
  }, [lowTime]);
  const prevPhase = useRef(room?.phase);
  useEffect(() => {
    const ph = room?.phase;
    if (prevPhase.current === "playing" && (ph === "won" || ph === "lost" || ph === "over")) {
      stopSfx("countdown");
      const win = ph === "won" || (ph === "over" && room?.winner === room?.me);
      sfx(win ? "victory" : "gameover");
    }
    prevPhase.current = ph;
  }, [room?.phase, room?.winner, room?.me]);

  const send = async () => {
    if (!word.trim() || busy) return;
    setBusy(true);
    const r = await post({ action: "word", code: room!.code, word });
    setBusy(false);
    if (r.room) setWord("");
  };

  const share = async () => {
    const url = `${window.location.origin}/?room=${room!.code}`;
    if (navigator.share) await navigator.share({ title: "Word Chain Arena co-op", text: `Help me beat the Lexicon Golem! Room ${room!.code}`, url }).catch(() => {});
    else {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    }
  };

  // ---------- lobby / entry ----------
  if (!room) {
    return (
      <div className="flex flex-col gap-4">
        <div className="pixel-panel p-5 text-center">
          <div className="font-pixel text-2xl text-cyan-300">🌐 PLAY ONLINE</div>
          <p className="mt-2 text-white/80">
            <b className="text-cyan-300">🤝 Co-op</b> (2–9 players): take turns against a tougher golem, shared hearts.
          </p>
          <p className="mt-1 text-white/80">
            <b className="text-yellow-300">⚔️ Versus</b> (2–9 players): chain words to each other. Miss or time out = lose a heart. Last one standing wins!
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button disabled={busy} onClick={async () => { setBusy(true); await post({ action: "create", mode: "coop" }); setBusy(false); }} className="pixel-btn bg-cyan-400 py-4 font-pixel text-lg text-black disabled:opacity-40">
            🤝 CO-OP
          </button>
          <button disabled={busy} onClick={async () => { setBusy(true); await post({ action: "create", mode: "versus" }); setBusy(false); }} className="pixel-btn btn-pink py-4 font-pixel text-lg text-white disabled:opacity-40">
            ⚔️ VERSUS
          </button>
        </div>
        <div className="pixel-panel flex gap-2 p-3">
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 4))} placeholder="CODE" className="w-full min-w-0 bg-black/40 px-3 py-2 font-pixel text-2xl tracking-[0.3em] uppercase outline-none" />
          <button disabled={code.length !== 4 || busy} onClick={async () => { setBusy(true); await post({ action: "join", code }); setBusy(false); }} className="pixel-btn bg-cyan-400 px-4 font-pixel text-lg text-black disabled:opacity-40">
            JOIN
          </button>
        </div>
        {err && <p className="text-center font-bold text-red-400">{err}</p>}
        <button onClick={onExit} className="text-sm text-white/60 underline">← Back</button>
      </div>
    );
  }

  const left = Math.max(0, room.msLeft - Math.max(0, now - (room.at ?? now)));
  const turnName = room.players[room.turn] ?? "?";
  const need = needLetterOf(room.chain, room.letter);

  if (room.phase === "lobby") {
    const isHost = room.me === 0;
    return (
      <div className="flex flex-col gap-4">
        <div className="pixel-panel p-5 text-center">
          <div className="text-sm text-white/60">ROOM CODE</div>
          <div className="font-pixel text-5xl tracking-[0.3em] text-yellow-300">{room.code}</div>
          <div className="mt-1 font-pixel text-sm text-white/70">{room.mode === "versus" ? "⚔️ VERSUS" : "🤝 CO-OP"} · {room.players.length}/9 players</div>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            {Array.from({ length: Math.min(9, Math.max(2, room.players.length + 1)) }, (_, i) => i).map((i) => (
              <div key={i} className={`pixel-panel w-20 p-1.5 ${room.players[i] ? "" : "opacity-50"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={MAGES[i % MAGES.length]} alt="" className="pixel mx-auto h-10 w-10" />
                <div className="truncate font-pixel text-sm">{room.players[i] ?? "waiting…"}</div>
              </div>
            ))}
          </div>
        </div>
        {room.players.length < 9 && (
          <button onClick={share} className="pixel-btn bg-yellow-400 py-3 font-pixel text-lg text-black">
            📨 Invite a friend
          </button>
        )}
        {copied && <p className="-mt-2 text-center text-sm text-yellow-300">Link copied!</p>}
        {isHost ? (
          <button disabled={room.players.length < 2} onClick={() => post({ action: "start", code: room.code })} className="pixel-btn btn-pink py-4 font-pixel text-2xl text-white disabled:opacity-40">
            {room.players.length < 2 ? "Waiting for teammate…" : "▶ START"}
          </button>
        ) : (
          <p className="text-center font-pixel text-lg text-cyan-300">Waiting for host to start…</p>
        )}
        {err && <p className="text-center font-bold text-red-400">{err}</p>}
        {room.mode === "versus" && <RoomChat chat={chat} me={room.me} onSend={sendChat} />}
        <button onClick={onExit} className="text-sm text-white/60 underline">← Leave</button>
      </div>
    );
  }

  if (room.mode === "versus") {
    const over = room.phase === "over";
    return (
      <div className={`flex flex-col gap-3 ${fx?.kind === "hurt" ? "screenshake" : ""}`}>
        {fx?.kind === "hurt" && <BossAttack key={`a${fx.id}`} kind={ATTACKS[fx.id % ATTACKS.length]} />}
      <CurseBanner text={curse} />
        <CurseBanner text={curse} />
        <div className="arena-frame relative overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/arena.png" alt="" className="pixel absolute inset-0 h-full w-full object-cover" />
          <div className="kb-hide relative z-20 p-3 text-center font-pixel text-sm drop-shadow-[2px_2px_0_#07071a]">⚔️ VERSUS · LAST WORD STANDING</div>
          <div className={`relative z-20 grid gap-1.5 px-3 py-2 ${room.players.length > 6 ? "grid-cols-5" : "grid-cols-3"}`}>
            {room.players.map((p, i) => {
              const out = (room.hp[i] ?? 0) <= 0;
              const active = room.turn === i && room.phase === "playing";
              return (
                <div key={i} className={`flex flex-col items-center border-2 bg-black/50 p-1 ${active ? "border-yellow-300" : "border-transparent"} ${out ? "opacity-40 grayscale" : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={MAGES[i % MAGES.length]} alt="" className={`pixel ${room.players.length > 6 ? "h-7 w-7" : "h-10 w-10"} ${active ? "animate-[bob_0.8s_ease-in-out_infinite]" : ""}`} />
                  <span className="max-w-full truncate font-pixel text-[11px]">
                    {out ? "💀 " : ""}
                    {p}
                    {room.me === i ? " (you)" : ""}
                  </span>
                  <span className="flex gap-0.5">
                    {Array.from({ length: 3 }, (_, h) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={h} src="/assets/heart.png" alt="" className={`pixel h-3 w-3 ${h < (room.hp[i] ?? 0) ? "" : "opacity-20 grayscale"}`} />
                    ))}
                  </span>
                </div>
              );
            })}
          </div>
          {fx && (
            <span key={`d${fx.id}`} className={`pointer-events-none absolute left-1/2 top-1/2 z-30 -translate-x-1/2 whitespace-nowrap font-pixel text-xl drop-shadow-[3px_3px_0_#07071a] animate-[floatup_1.1s_ease-out_forwards] ${fx.kind === "hit" ? "text-green-300" : fx.kind === "hurt" ? "text-red-400" : "text-cyan-300"}`}>
              {fx.text}
            </span>
          )}
        </div>
        <div className="kb-chain pixel-panel flex min-h-16 flex-wrap content-start gap-2 p-3 text-base">
          {room.chain.length === 0 && <span className="text-white/50">First word starts with “{room.letter.toUpperCase()}”.</span>}
          {room.chain.slice(-10).map((w, i, arr) => {
            const by = room.lastBy[room.chain.length - arr.length + i] ?? 0;
            return (
              <span key={room.chain.length - arr.length + i} className="bg-white/10 px-2 py-0.5 font-bold">
                <TapWord word={w} /> <span className="text-[10px] text-white/50">{room.players[by]}</span>
              </span>
            );
          })}
        </div>
        {room.miss && (
          <div key={`m${room.miss.id}`} className="flex flex-wrap items-center gap-x-2 border-2 border-red-500/70 bg-red-950/70 px-2 py-1 text-sm animate-[shake_0.3s]">
            <span className="font-pixel text-red-300">✗ {room.players[room.miss.by] ?? "?"}</span>
            <span className="font-bold text-red-200 line-through decoration-2">{room.miss.word}</span>
            <span className="text-white/70">· {room.miss.reason}</span>
            {room.miss.suggest && (
              <span className="text-white/70">
                · did you mean{" "}
                {room.miss.by === room.me && myTurn ? (
                  <button type="button" onClick={() => { setWord(room.miss!.suggest!); inputRef.current?.focus({ preventScroll: true }); }} className="border-b-2 border-dashed border-yellow-300 font-bold text-yellow-300">
                    {room.miss.suggest}
                  </button>
                ) : (
                  <b className="text-yellow-300">{room.miss.suggest}</b>
                )}
                ?
              </span>
            )}
          </div>
        )}
        {room.rules.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {room.rules.map((r, i) => (
              <span key={i} className="border-2 border-red-400 bg-red-950/60 px-2 py-1 text-sm font-bold text-red-200">🚫 {ruleText(r)}</span>
            ))}
          </div>
        )}
        {!over ? (
          <>
            <div className="flex items-center justify-between">
              <div className={`font-pixel text-lg ${myTurn ? "text-yellow-300" : "text-white/60"}`}>{myTurn ? "⚡ YOUR TURN!" : `${turnName}'s turn…`}</div>
              <div className={`font-pixel text-2xl ${left < 6000 ? "animate-pulse text-red-400" : "text-cyan-300"}`}>{(left / 1000).toFixed(0)}s</div>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex gap-2">
              <div className="pixel-btn flex w-14 flex-col items-center justify-center bg-cyan-400 text-black">
                <span className="text-[9px] font-bold">START</span>
                <span className="font-pixel text-2xl">{need.toUpperCase()}</span>
              </div>
              <input ref={inputRef} value={word} disabled={!myTurn || busy} onChange={(e) => {
                sfx("click");
                setWord(e.target.value);
              }} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={myTurn ? "type a word…" : (room.hp[room.me] ?? 0) <= 0 ? "you're out, spectating" : "wait for your turn"} className="min-w-0 flex-1 border-2 border-cyan-400 bg-black/50 px-3 py-3 text-xl font-bold outline-none disabled:opacity-40" />
              <button disabled={!myTurn || busy || !word.trim()} className="pixel-btn bg-fuchsia-500 px-4 font-pixel text-lg text-white disabled:opacity-40">{busy ? "…" : "⚔"}</button>
            </form>
            <p className="kb-hide -mt-1 text-center text-xs text-white/50">Careful: a wrong word costs a heart!</p>
            {err && <p className="text-center font-bold text-red-400">{err}</p>}
            <RoomChat chat={chat} me={room.me} onSend={sendChat} />
            <button onClick={() => { void post({ action: "leave", code: room.code }); onExit(); }} className="kb-hide text-sm text-white/50 underline">Leave match</button>
          </>
        ) : (
          <div className="pixel-panel p-5 text-center">
            <div className="font-pixel text-3xl text-yellow-300">{room.winner === room.me ? "🏆 YOU WIN!" : room.winner != null ? `🏆 ${room.players[room.winner]} WINS!` : "DRAW"}</div>
            <p className="mt-2">{room.chain.length} words chained</p>
            <p className="mt-2 text-sm text-white/70">
              {room.saving ? "⛓ Saving to KUB Chain…" : room.tx ? (
                <a className="underline" href={explorerTx(CHAIN_ID, room.tx)} target="_blank" rel="noreferrer">⛓ Saved on KUB Chain ↗</a>
              ) : ""}
            </p>
            <button onClick={() => void post({ action: "again", code: room.code })} className="pixel-btn mt-4 w-full bg-yellow-300 py-3 font-pixel text-xl text-black">🔁 PLAY AGAIN</button>
          <button onClick={onExit} className="pixel-btn btn-pink mt-2 w-full py-3 font-pixel text-xl text-white">MENU</button>
          </div>
        )}
        {over && <RoomChat chat={chat} me={room.me} onSend={sendChat} />}
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-3 ${fx?.kind === "hurt" ? "screenshake" : ""}`}>
      {fx?.kind === "hurt" && <BossAttack key={`a${fx.id}`} kind={ATTACKS[fx.id % ATTACKS.length]} />}
      <div className="arena-frame relative overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/arena.png" alt="" className="pixel absolute inset-0 h-full w-full object-cover" />
        {fx?.kind === "hit" && <div key={`w${fx.id}`} className="pointer-events-none absolute inset-0 z-10 animate-[whiteflash_0.35s_ease-out] bg-white/60" />}
        {fx?.kind === "hurt" && <div key={`r${fx.id}`} className="pointer-events-none absolute inset-0 z-10 animate-[redflash_0.5s_ease-out] bg-red-600/50" />}
        <div className="kb-top relative z-20 p-3">
          <div className="flex items-center justify-between font-pixel text-[13px] drop-shadow-[2px_2px_0_#07071a]">
            <span>👑 LEXICON GOLEM · CO-OP</span>
            <span>HP {room.bossHp}/{room.maxBossHp}</span>
          </div>
          <div className="mt-1 flex gap-[2px] border-2 border-black bg-black/70 p-[3px]">
            {Array.from({ length: room.maxBossHp }, (_, i) => (
              <div key={i} className={`h-3 flex-1 transition-all duration-300 ${i < room.bossHp ? "bg-gradient-to-b from-pink-400 to-fuchsia-700" : "bg-white/10"}`} />
            ))}
          </div>
        </div>
        <div className="kb-arena relative z-20 flex h-48 items-end justify-center gap-3 pb-3">
          {[0, 1].map((i) => (
            <div key={i} className={`mb-2 flex flex-col items-center ${i === 1 ? "order-3" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={i === 0 ? "/assets/mage.png" : "/assets/mage-chrono.png"} alt="" className={`pixel h-12 w-12 ${room.turn === i && room.phase === "playing" ? "animate-[bob_0.8s_ease-in-out_infinite] drop-shadow-[0_0_6px_#3ff0ff]" : "opacity-70"}`} />
              <span className="max-w-16 truncate font-pixel text-[11px]">{room.players[i]}{room.me === i ? " (you)" : ""}</span>
            </div>
          ))}
          <div className="relative order-2 flex flex-col items-center">
            <div className="speech absolute -top-14 left-1/2 w-44 -translate-x-1/2 text-center text-sm leading-snug" key={room.taunt}>
              {room.taunt}
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={fx?.kind === "hit" ? "/assets/golem-hit.png" : "/assets/golem.png"} alt="Lexicon Golem" className={`pixel relative z-10 h-32 w-32 ${fx?.kind === "hit" ? "animate-[recoil_0.45s_ease-out]" : fx?.kind === "hurt" ? "animate-[lunge_0.5s_ease-out]" : "animate-[bob_1.6s_ease-in-out_infinite]"}`} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/stage.png" alt="" className="pixel -mt-4 h-5 w-36" />
            {fx && (
              <span key={`d${fx.id}`} className={`pointer-events-none absolute left-1/2 top-4 z-30 -translate-x-1/2 whitespace-nowrap font-pixel text-xl drop-shadow-[3px_3px_0_#07071a] animate-[floatup_1.1s_ease-out_forwards] ${fx.kind === "hit" ? "text-yellow-300" : fx.kind === "hurt" ? "text-red-400" : "text-cyan-300"}`}>
                {fx.text}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="kb-chain pixel-panel flex min-h-16 flex-wrap content-start gap-2 p-3 text-base">
        {room.chain.length === 0 && <span className="text-white/50">Chain is empty. Start with “{room.letter.toUpperCase()}”.</span>}
        {room.chain.slice(-10).map((w, i, arr) => {
          const by = room.lastBy[room.chain.length - arr.length + i];
          return (
            <span key={room.chain.length - arr.length + i} className={`px-2 py-0.5 font-bold ${by === null ? "bg-fuchsia-900/60 text-fuchsia-200" : by === 0 ? "bg-cyan-900/60 text-cyan-200" : "bg-amber-900/60 text-amber-200"}`}>
              <TapWord word={w} />
            </span>
          );
        })}
      </div>
      {room.miss && (
        <div key={`m${room.miss.id}`} className="flex flex-wrap items-center gap-x-2 border-2 border-red-500/70 bg-red-950/70 px-2 py-1 text-sm animate-[shake_0.3s]">
          <span className="font-pixel text-red-300">✗ {room.players[room.miss.by] ?? "?"}</span>
          <span className="font-bold text-red-200 line-through decoration-2">{room.miss.word}</span>
          <span className="text-white/70">· {room.miss.reason}</span>
            {room.miss.suggest && (
              <span className="text-white/70">
                · did you mean{" "}
                {room.miss.by === room.me && myTurn ? (
                  <button type="button" onClick={() => { setWord(room.miss!.suggest!); inputRef.current?.focus({ preventScroll: true }); }} className="border-b-2 border-dashed border-yellow-300 font-bold text-yellow-300">
                    {room.miss.suggest}
                  </button>
                ) : (
                  <b className="text-yellow-300">{room.miss.suggest}</b>
                )}
                ?
              </span>
            )}
        </div>
      )}

      {room.rules.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {room.rules.map((r, i) => (
            <span key={i} className="border-2 border-red-400 bg-red-950/60 px-2 py-1 text-sm font-bold text-red-200">🚫 {ruleText(r)}</span>
          ))}
        </div>
      )}

      {room.phase === "playing" ? (
        <>
          <div className="flex items-center justify-between">
            <div className="flex gap-1.5">
              {Array.from({ length: room.maxHearts }, (_, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src="/assets/heart.png" alt="" className={`pixel h-8 w-8 ${i < room.hearts ? "" : "opacity-25 grayscale"}`} />
              ))}
            </div>
            <div className={`font-pixel text-2xl ${left < 6000 ? "animate-pulse text-red-400" : "text-cyan-300"}`}>{(left / 1000).toFixed(0)}s</div>
          </div>
          <div className={`text-center font-pixel text-lg ${myTurn ? "text-yellow-300" : "text-white/60"}`}>
            {myTurn ? "⚡ YOUR TURN!" : `${turnName}'s turn…`}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex gap-2">
            <div className="pixel-btn flex w-14 flex-col items-center justify-center bg-cyan-400 text-black">
              <span className="text-[9px] font-bold">START</span>
              <span className="font-pixel text-2xl">{need.toUpperCase()}</span>
            </div>
            <input ref={inputRef} value={word} disabled={!myTurn || busy} onChange={(e) => {
                sfx("click");
                setWord(e.target.value);
              }} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={myTurn ? "type a word…" : "wait for your turn"} className="min-w-0 flex-1 border-2 border-cyan-400 bg-black/50 px-3 py-3 text-xl font-bold outline-none disabled:opacity-40" />
            <button disabled={!myTurn || busy || !word.trim()} className="pixel-btn bg-fuchsia-500 px-4 font-pixel text-lg text-white disabled:opacity-40">{busy ? "…" : "⚔"}</button>
          </form>
          {err && <p className="text-center font-bold text-red-400">{err}</p>}
        </>
      ) : (
        <div className="pixel-panel p-5 text-center">
          <div className={`font-pixel text-3xl ${room.phase === "won" ? "text-yellow-300" : "text-red-400"}`}>{room.phase === "won" ? "🏆 TEAM VICTORY!" : "💀 DEFEATED"}</div>
          <p className="mt-2">{room.players.join(" + ")} · {Math.ceil(room.chain.length / 2)} words</p>
          <p className="mt-2 text-sm text-white/70">
            {room.saving ? "⛓ Saving to KUB Chain…" : room.tx ? (
              <a className="underline" href={explorerTx(CHAIN_ID, room.tx)} target="_blank" rel="noreferrer">⛓ Saved on KUB Chain ↗</a>
            ) : room.tx === null ? "Not saved on-chain" : ""}
          </p>
          <button onClick={() => void post({ action: "again", code: room.code })} className="pixel-btn mt-4 w-full bg-yellow-300 py-3 font-pixel text-xl text-black">🔁 PLAY AGAIN</button>
          <button onClick={onExit} className="pixel-btn btn-pink mt-2 w-full py-3 font-pixel text-xl text-white">MENU</button>
        </div>
      )}
      {room.phase === "playing" && (
        <button onClick={() => { void post({ action: "leave", code: room.code }); onExit(); }} className="kb-hide text-sm text-white/50 underline">Leave match</button>
      )}
    </div>
  );
}
