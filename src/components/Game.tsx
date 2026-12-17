"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  MINI_EVERY,
  MINI_HP,
  MOBS,
  PLAYER_HP,
  STAGES,
  checkPlayerWord,
  curseIn,
  hitOf,
  needLetterOf,
  nextLetter,
  normalize,
  ruleText,
  runState,
  type Rule,
} from "@/lib/rules";
import {
  OUTFITS,
  coinsFor,
  extraHearts,
  extraSeconds,
  loadProgress,
  saveProgress,
  type Progress,
} from "@/lib/progress";
import { NameModal, Wardrobe } from "@/components/Extras";
import { signIn, signOut } from "next-auth/react";
import Coop from "@/components/Coop";
import { useKeyboard } from "@/lib/useKeyboard";
import { preloadSfx, setMusic, setSound, sfx, stopSfx, useSound } from "@/lib/sound";
import { UsdtPass } from "@/components/UsdtPass";
import { WordBook } from "@/components/WordBook";
import { TapWord } from "@/components/TapWord";
import { CurseBanner } from "@/components/CurseBanner";
import { addWords } from "@/lib/vocab";
import { SolanaStamp } from "@/components/SolanaStamp";
import { Intro, LoginScreen, MenuList, StoryMap } from "@/components/Front";
import { LEVELS, levelCfg, saveStars, starsFor, type Diff } from "@/lib/story";
import BossAttack, { ATTACKS } from "@/components/BossAttack";
import { explorerTx, useArena } from "@/lib/useArena";

type Phase =
  "menu" | "starting" | "playing" | "over" | "submitting" | "done" | "coop";
type Mode = "chain" | "practice";

const LETTERS = "abcdefghilmnoprstw";
const nowMs = () => Date.now();
const turnSeconds = (playerWords: number) => Math.max(10, 20 - playerWords);
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export default function Game() {
  const arena = useArena();
  const [phase, setPhase] = useState<Phase>("menu");
  const [mode, setMode] = useState<Mode>("practice");
  const [error, setError] = useState<string | null>(null);
  const [txStatus, setTxStatus] = useState<string | null>(null);
  const opRef = useRef(0);

  const [matchId, setMatchId] = useState<bigint | null>(null);
  const [startTx, setStartTx] = useState<string | null>(null);
  const [submitTx, setSubmitTx] = useState<string | null>(null);
  const [onchainScore, setOnchainScore] = useState<{
    score: number;
    newWords: number;
    won: boolean;
  } | null>(null);

  const [startLetter, setStartLetter] = useState("a");
  const [chain, setChain] = useState<string[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [curseText, setCurseText] = useState<string | null>(null);
  const [hearts, setHearts] = useState(PLAYER_HP);
  const [taunt, setTaunt] = useState("Name a word. If you dare.");
  const [input, setInput] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [suggest, setSuggest] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(0);
  const [won, setWon] = useState(false);
  const [shake, setShake] = useState(false);
  const [board, setBoard] = useState<
    { player: string; name?: string | null; score: number }[]
  >([]);
  const [bossHit, setBossHit] = useState(false);
  const [fx, setFx] = useState<{
    kind: "hit" | "hurt";
    id: number;
    text: string;
  } | null>(null);
  const [tut, setTut] = useState<number | null>(null);
  const [splash, setSplash] = useState(false);
  const [stageBanner, setStageBanner] = useState<number | null>(null);
  const [koStage, setKoStage] = useState<number | null>(null);
  const kb = useKeyboard();
  const compact = kb.open && (phase === "playing" || phase === "coop");
  type Duel = {
    from: string;
    score: number;
    words: number;
    won: boolean;
    letter: string;
  };
  const [duelIn, setDuelIn] = useState<{ token: string; duel: Duel } | null>(
    null,
  );
  const [duelActive, setDuelActive] = useState<Duel | null>(null);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [nameModal, setNameModal] = useState<"first" | "edit" | null>(null);
  const [earned, setEarned] = useState<number | null>(null);
  const outfit = progress?.equipped ?? "apprentice";
  const [screen, setScreen] = useState<"intro" | "login" | "title" | "modes" | "story" | "shop" | "board" | "settings" | "words">("title");
  const [story, setStory] = useState<{ level: number; diff: Diff } | null>(null);
  const [lastStars, setLastStars] = useState<number | null>(null);
  const cfg = story ? levelCfg(story.level, story.diff) : null;
  const heartsFor = (c: ReturnType<typeof levelCfg> | null) => Math.max(1, PLAYER_HP + extraHearts(outfit) + (c ? c.hearts - PLAYER_HP : 0));
  const secsFor = (c: ReturnType<typeof levelCfg> | null, pw: number) => Math.max(6, turnSeconds(pw) + extraSeconds(outfit) + (c?.secs ?? 0));
  const maxHearts = heartsFor(cfg);
  const turnSecs = (pw: number) => secsFor(cfg, pw);
  const updateProgress = (p: Progress) => {
    setProgress(p);
    saveProgress(p);
  };
  const [pid, setPid] = useState("");
  const [ticket, setTicket] = useState<string | null>(null);
  const [matchPid, setMatchPid] = useState<string | null>(null);
  const [coopCode, setCoopCode] = useState<string | undefined>(undefined);
  const [me, setMe] = useState<{
    google: boolean;
    email?: boolean;
    reset?: boolean;
    coop?: boolean;
    user: { pid: string; name: string | null; image: string | null } | null;
  } | null>(null);
  const [save, setSave] = useState<{
    state: "idle" | "saving" | "saved" | "error" | "off";
    msg?: string;
    tx?: string;
    score?: number;
    newWords?: number;
  }>({ state: "idle" });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let n = localStorage.getItem("wca:name");
    if (!n) {
      n = `Guest-${Math.floor(1000 + Math.random() * 9000)}`;
      localStorage.setItem("wca:name", n);
    }
    let id = localStorage.getItem("wca:pid");
    if (!id) {
      id = `guest:${crypto.randomUUID()}`;
      localStorage.setItem("wca:pid", id);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read localStorage after hydration
    setName(n);
    setProgress(loadProgress());
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!sessionStorage.getItem("wca:intro") && !window.location.search) setScreen("intro");
    const roomQ = new URLSearchParams(window.location.search).get("room");
    if (roomQ && /^[A-Za-z0-9]{4}$/.test(roomQ)) {
      setCoopCode(roomQ.toUpperCase());
      setPhase("coop");
      window.history.replaceState(null, "", "/");
    }
    const dt = new URLSearchParams(window.location.search).get("duel");
    if (dt)
      fetch(`/api/duel?t=${encodeURIComponent(dt)}`)
        .then((r) => r.json())
        .then((d) => d.duel && setDuelIn({ token: dt, duel: d.duel }))
        .catch(() => {});
    fetch("/api/me")
      .then((r) => r.json())
      .then((d) => {
        setMe(d);
        if (d.user?.name && !localStorage.getItem("wca:named")) {
          const gn = String(d.user.name)
            .replace(/[^A-Za-z0-9 _.-]/g, "")
            .slice(0, 16);
          if (gn.length >= 3) {
            setName(gn);
            localStorage.setItem("wca:name", gn);
          }
        }
      })
      .catch(() => {});
    setPid(id);
  }, []);

  const playerWords = Math.ceil(chain.length / 2);
  const rs = runState(chain);
  const foe = STAGES[rs.stage - 1];
  const isMini = rs.stage > MOBS;
  const maxHp = isMini ? MINI_HP : 1;
  const bossHp = won ? 0 : isMini ? Math.max(0, MINI_HP - rs.miniDmg) : 1;
  const needLetter = needLetterOf(chain, startLetter);
  const secs = turnSecs(playerWords);
  const left = Math.max(0, (deadline - now) / 1000);

  const refreshBoard = useCallback(() => {
    fetch("/api/leaderboard")
      .then((r) => r.json())
      .then((d) => setBoard(d.board ?? []))
      .catch((e) => console.warn("leaderboard read failed", e));
  }, []);

  useEffect(() => {
    refreshBoard();
  }, [refreshBoard]);

  const flash = (kind: "hit" | "hurt", text: string) => {
    if (kind === "hit") {
      stopSfx("countdown");
      sfx("correct");
    }
    const id = Date.now();
    setFx({ kind, id, text });
    setTimeout(() => setFx((f) => (f && f.id === id ? null : f)), 900);
  };

  const bump = () => {
    sfx("wrong"); // a rejected word or a timeout
    setShake(true);
    setTimeout(() => setShake(false), 400);
  };

  const beginPlay = (letter: string, c: ReturnType<typeof levelCfg> | null) => {
    setStartLetter(letter);
    setChain([]);
    setRules([]);
    setHearts(heartsFor(c));
    setLastStars(null);
    setEarned(null);
    setWon(false);
    setInput("");
    setHint(null);
    setTaunt("Name a word. If you dare.");
    setOnchainScore(null);
    setSubmitTx(null);
    setDeadline(Date.now() + secsFor(c, 0) * 1000);
    setNow(Date.now());
    setPhase("playing");
    setSplash(true);
    setTimeout(() => setSplash(false), 1100);
    if (!localStorage.getItem("wca:tut")) setTut(0);
    else setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 50);
  };

  const startPractice = async (duelToken?: string, st: { level: number; diff: Diff } | null = null) => {
    setStory(st);
    const c = st ? levelCfg(st.level, st.diff) : null;
    setMode("practice");
    setMatchId(null);
    setStartTx(null);
    setSave({ state: "idle" });
    setTicket(null);
    setShareMsg(null);
    if (!duelToken) setDuelActive(null);
    let letter = LETTERS[Math.floor(Math.random() * LETTERS.length)];
    try {
      const r = await fetch("/api/match/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pid, duel: duelToken }),
        signal: AbortSignal.timeout(4000),
      }).then((x) => x.json());
      if (r.letter) letter = r.letter;
      setTicket(r.ticket ?? null);
      setMatchPid(r.pid ?? null);
      if (!r.onchain) setSave({ state: "off" });
    } catch {
      setSave({ state: "off" });
    }
    beginPlay(letter, c);
  };

  const duelScore =
    Math.ceil(chain.length / 2) * 10 +
    (won ? 100 : 0) +
    Math.max(0, hearts) * 10;

  const challenge = async () => {
    try {
      const r = await fetch("/api/duel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          from: name,
          score: duelScore,
          words: Math.ceil(chain.length / 2),
          won,
          letter: startLetter,
        }),
      }).then((x) => x.json());
      const url = `${window.location.origin}/?duel=${encodeURIComponent(r.token)}`;
      const text = `${name} scored ${duelScore} vs the Lexicon Golem. Can you beat me? ⚔️`;
      if (navigator.share) {
        await navigator
          .share({ title: "Word Chain Arena duel", text, url })
          .catch(() => {});
        setShareMsg("Challenge sent!");
      } else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setShareMsg("Link copied! Send it to a friend.");
      }
    } catch {
      setShareMsg("Couldn't create the link, try again");
    }
  };

  const saveGuest = useCallback(
    async (words: string[]) => {
      if (!ticket || words.length === 0) return;
      setSave({ state: "saving" });
      try {
        const r = await fetch("/api/match/save", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            ticket,
            pid: matchPid ?? pid,
            name,
            chain: words,
          }),
        }).then((x) => x.json());
        if (r.ok)
          setSave({
            state: "saved",
            tx: r.hash,
            score: r.score,
            newWords: r.newWords,
          });
        else setSave({ state: "error", msg: r.reason });
        if (r.ok) refreshBoard();
      } catch {
        setSave({ state: "error", msg: "Network error" });
      }
    },
    [ticket, pid, matchPid, name, refreshBoard],
  );

  // Award in-game coins once per finished match.
  useEffect(() => {
    if (phase !== "over" || earned !== null || !progress) return;
    const c = coinsFor(won, Math.ceil(chain.length / 2), outfit);
    addWords(chain, (i) => i % 2 === 0); // word book: player words at even indices
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot reward when the game ends
    setEarned(c);
    updateProgress({
      ...progress,
      coins: progress.coins + c,
      games: progress.games + 1,
      wins: progress.wins + (won ? 1 : 0),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Guests: record the finished match on KUB automatically (relayer pays gas).
  useEffect(() => {
    if (
      phase === "over" &&
      mode === "practice" &&
      save.state === "idle" &&
      ticket &&
      chain.length > 0
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- kick off async save when the game ends
      void saveGuest(chain);
    }
  }, [phase, mode, save.state, ticket, chain, saveGuest]);

  const startOnChain = async () => {
    setError(null);
    setMode("chain");
    setPhase("starting");
    const op = ++opRef.current;
    try {
      const r = await arena.startMatch(setTxStatus);
      if (op !== opRef.current) return; // cancelled
      setMatchId(r.matchId);
      setStartTx(r.hash);
      beginPlay(r.letter, null);
    } catch (e) {
      if (op !== opRef.current) return;
      setError(shortErr(e));
      setPhase("menu");
    } finally {
      setTxStatus(null);
    }
  };

  // After a hit the player gets a fresh start letter (boss swaps its last word; same chain link).
  const [hitN, setHitN] = useState(0);
  useEffect(() => {
    if (!hitN || phase !== "playing") return;
    let cancelled = false;
    (async () => {
      try {
        if (chain.length >= 2) {
          const r = await fetch("/api/boss/reroll", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ chain, rules }),
          }).then((x) => x.json());
          if (!cancelled && r.ok) {
            setChain((c) => (c.length === chain.length ? [...c.slice(0, -1), r.bossWord] : c));
            setTaunt(`Too slow! Try this one: ${String(r.bossWord).toUpperCase()}`);
          }
        } else if (chain.length === 0 && mode === "practice") {
          const r = await fetch("/api/match/start", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ pid }),
          }).then((x) => x.json());
          if (!cancelled && r.letter) {
            setStartLetter(r.letter);
            setTicket(r.ticket ?? null);
            setMatchPid(r.pid ?? null);
            setTaunt(`Too slow! New letter: ${String(r.letter).toUpperCase()}`);
          }
        }
      } catch {
        /* keep the old letter */
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hitN]);

  // Sound: music follows the screen, a jingle when a game ends, a ticking clock under 5 seconds.
  const sound = useSound();
  useEffect(() => {
    preloadSfx();
  }, []);
  useEffect(() => {
    setMusic(phase === "playing" || phase === "coop" ? "play" : phase === "menu" || phase === "starting" ? "menu" : "off");
  }, [phase]);
  const prevPhase = useRef(phase);
  useEffect(() => {
    if (phase === "over" && prevPhase.current === "playing") {
      stopSfx("countdown");
      sfx(won ? "victory" : "gameover");
    }
    prevPhase.current = phase;
  }, [phase, won]);
  const lowTime = phase === "playing" && !thinking && tut === null && !curseText && left > 0 && left < 5;
  useEffect(() => {
    if (lowTime) sfx("countdown");
    else stopSfx("countdown");
  }, [lowTime]);

  // Timer: timeout damages the player and restarts the turn (chain stays alternating).
  useEffect(() => {
    if (phase !== "playing" || thinking || tut !== null) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= deadline) {
        bump();
        flash("hurt", "-1 ❤️");
        setHearts((h) => {
          const nh = h - 1;
          if (nh <= 0) setPhase("over");
          return nh;
        });
        setTaunt("Too slow! ⏰");
        setDeadline(t + secs * 1000);
        setHitN((n) => n + 1);
      }
    }, 100);
    return () => clearInterval(id);
  }, [phase, thinking, deadline, secs, tut]);

  const submitWord = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (thinking || phase !== "playing") return;
    const word = normalize(input);
    const err = checkPlayerWord(word, needLetter, chain, rules);
    if (err) {
      setHint(err);
      bump();
      return;
    }
    setThinking(true);
    setHint(null);
    setSuggest(null);
    const pausedLeft = deadline - nowMs();
    try {
      const res = await fetch("/api/boss", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ startLetter, chain, word, rules, ...(cfg ? { ruleFrom: cfg.ruleFrom } : {}) }),
      }).then((r) => r.json());
      if (!res.ok) {
        setHint(res.reason ?? "Invalid word");
        setSuggest(typeof res.suggest === "string" ? res.suggest : null);
        bump();
        setDeadline(nowMs() + pausedLeft);
        return;
      }
      setInput("");
      setBossHit(true);
      setTimeout(() => setBossHit(false), 450);
      const h = hitOf(word, Math.floor(chain.length / 2));
      const before = runState(chain);
      const after = runState([...chain, word]);
      if (before.stage <= MOBS) {
        flash("hit", "K.O.!");
        setKoStage(before.stage);
        setTimeout(() => setKoStage(null), 450);
      } else if (after.miniDmg > before.miniDmg)
        flash(
          "hit",
          `${h.combo ? "COMBO! " : ""}${h.crit ? "CRIT! " : h.lucky ? "LUCKY! " : ""}-${h.dmg}`,
        );
      else flash("hit", `⚡ CHARGE ${after.charge}/${MINI_EVERY}`);
      if (!res.defeated && after.stage !== before.stage) {
        const st = after.stage;
        setTimeout(() => setStageBanner(st), 350);
        setTimeout(() => setStageBanner((b) => (b === st ? null : b)), 1700);
      }
      if (res.defeated) {
        setChain([...chain, word]);
        setWon(true);
        if (story) {
          const st = starsFor(true, hearts, maxHearts);
          saveStars(story.diff, story.level, st);
          setLastStars(st);
        }
        setTaunt(res.reason ?? "Impossible… defeated by a human! 💥");
        setPhase("over");
        return;
      }
      const next = [...chain, word, res.bossWord as string];
      const hadRule = new Set(rules.map((r) => JSON.stringify(r)));
      const added = (res.rules as Rule[]).filter((r) => !hadRule.has(JSON.stringify(r)));
      setChain(next);
      setRules(res.rules as Rule[]);
      setTaunt(res.taunt);
      // big announcement for a new curse; the clock waits for it
      const pause = added.length ? 2300 : 0;
      if (added.length) {
        setCurseText(ruleText(added[added.length - 1]));
        setTimeout(() => setCurseText(null), pause);
      }
      setDeadline(nowMs() + pause + turnSecs(Math.ceil(next.length / 2)) * 1000);
    } catch {
      setHint("Network error, try again");
      setDeadline(nowMs() + pausedLeft);
    } finally {
      setThinking(false);
      setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 30);
    }
  };

  const submitOnChain = async () => {
    if (matchId == null) return;
    setError(null);
    setPhase("submitting");
    const op = ++opRef.current;
    try {
      const r = await arena.submitMatch(matchId, chain, setTxStatus);
      if (op !== opRef.current) return;
      setSubmitTx(r.hash);
      setOnchainScore({
        score: Number(r.score ?? 0),
        newWords: Number(r.newWords ?? 0),
        won: !!r.won,
      });
      setPhase("done");
      refreshBoard();
    } catch (e) {
      if (op !== opRef.current) return;
      setError(shortErr(e));
      setPhase("over");
    } finally {
      setTxStatus(null);
    }
  };

  const timePct = Math.min(100, (left / secs) * 100);

  return (
    <div
      className={`mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-5 ${fx?.kind === "hurt" ? "screenshake" : ""} ${compact ? "kb-open" : ""}`}
      style={compact ? { top: kb.top, height: kb.height } : undefined}
    >
      {fx?.kind === "hurt" && (
        <BossAttack key={`a${fx.id}`} kind={ATTACKS[fx.id % ATTACKS.length]} />
      )}
      {phase === "playing" && <CurseBanner text={curseText} />}
      <header className="kb-hide flex items-center justify-between gap-2">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/logo.png"
            alt="Word Chain Arena"
            className="pixel h-12 w-auto"
          />
        </div>
        <div className="flex items-start gap-2">
        <button
          onClick={() => setSound({ muted: !sound.muted })}
          aria-label={sound.muted ? "Turn sound on" : "Mute sound"}
          title={sound.muted ? "Sound off" : "Sound on"}
          className="pixel-btn bg-black/40 px-2 py-1 text-lg leading-none"
        >
          {sound.muted ? "🔇" : "🔊"}
        </button>
        <div className="text-right text-sm leading-tight text-white/60">
          <button
            onClick={() => setNameModal("edit")}
            className="font-bold text-cyan-300 underline decoration-dotted"
          >
            {name} ✏️
          </button>
          {progress && (
            <div className="font-bold text-yellow-300">🪙 {progress.coins}</div>
          )}
          <div>
            {arena.isConnected && arena.address
              ? short(arena.address)
              : "guest"}
          </div>
        </div>
        </div>
      </header>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {phase === "coop" && (
        <Coop
          pid={me?.user?.pid ?? pid}
          name={name}
          joinCode={coopCode}
          onExit={() => {
            setCoopCode(undefined);
            setPhase("menu");
          }}
        />
      )}

      {(phase === "menu" || phase === "starting") && (
        <section className="flex flex-col gap-4">
          {screen === "intro" && (
            <Intro
              onDone={() => {
                sessionStorage.setItem("wca:intro", "1");
                const canLogin = me?.google || me?.email;
                setScreen(canLogin && !me?.user && !localStorage.getItem("wca:login") ? "login" : "title");
              }}
            />
          )}
          {screen === "login" && (
            <LoginScreen
              google={!!me?.google}
              email={!!me?.email}
              reset={!!me?.reset}
              onGoogle={() => {
                localStorage.setItem("wca:login", "google");
                void signIn("google", { redirectTo: "/" });
              }}
              onSignedIn={() => {
                localStorage.setItem("wca:login", "email");
                localStorage.setItem("wca:named", "1");
                const n = localStorage.getItem("wca:name");
                if (n) setName(n);
                fetch("/api/me")
                  .then((r) => r.json())
                  .then((d) => {
                    setMe(d);
                    if (d.user?.name) setName(String(d.user.name).slice(0, 16));
                  })
                  .catch(() => {});
                setScreen("title");
              }}
              onGuest={() => {
                localStorage.setItem("wca:login", "guest");
                setScreen("title");
              }}
            />
          )}
          {screen === "title" && (
            <>
              <div className="title-hero">
          <div className="pixel-panel p-5 text-center">
            <div className="arena-frame relative -mx-2 -mt-2 mb-1 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/assets/arena.png"
                alt=""
                className="pixel absolute inset-0 h-full w-full object-cover"
              />
              <div className="relative flex h-44 items-end justify-center gap-6 pb-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={OUTFITS[outfit].img}
                  alt="Word mage"
                  className="pixel mb-3 h-14 w-14"
                />
                <div className="flex flex-col items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/golem.png"
                    alt="Lexicon Golem"
                    className="pixel relative z-10 h-32 w-32 animate-[bob_1.6s_ease-in-out_infinite]"
                  />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/stage.png"
                    alt=""
                    className="pixel -mt-4 h-5 w-36 animate-[glow_2s_ease-in-out_infinite]"
                  />
                </div>
              </div>
            </div>
            <h2 className="mt-3 font-pixel text-xl text-cyan-300">
              Defeat the Lexicon Golem
            </h2>
            <ul className="mt-3 space-y-2 text-left text-base text-white/85">
              <li>
                🎲 Each word rolls a random next letter (shown after the golem’s word). Curses change every 3 words.
              </li>
              <li>
                👾 Beat 4 monsters (one word each), then the armored golem:
                every 3rd word breaks through.
              </li>
              <li>
                🚫 Dodge the golem’s bans and beat the clock. Your matches are
                saved on KUB Chain.
              </li>
            </ul>
          </div>
              </div>
          {duelIn && (
            <div className="pixel-panel animate-[pop_0.4s_ease-out] border-yellow-400 p-4 text-center">
              <div className="font-pixel text-lg text-yellow-300">
                ⚔️ DUEL CHALLENGE
              </div>
              <p className="mt-1 text-base">
                <b>{duelIn.duel.from}</b> scored{" "}
                <b className="text-yellow-300">{duelIn.duel.score}</b> starting
                with “{duelIn.duel.letter.toUpperCase()}”. Same letter, can you
                beat it?
              </p>
              <button
                onClick={() => {
                  setDuelActive(duelIn.duel);
                  const t = duelIn.token;
                  setDuelIn(null);
                  window.history.replaceState(null, "", "/");
                  void startPractice(t);
                }}
                className="pixel-btn mt-3 w-full bg-yellow-400 py-3 font-pixel text-xl text-black"
              >
                ACCEPT DUEL
              </button>
            </div>
          )}
              <MenuList
                items={[
                  { id: "start", label: "START GAME", hint: "Story, co-op or online", onSelect: () => (localStorage.getItem("wca:named") ? setScreen("modes") : setNameModal("first")) },
                  { id: "shop", label: "SHOP", hint: "Outfits & mystery box", onSelect: () => setScreen("shop") },
                  { id: "words", label: "WORD BOOK", hint: "Words from your games + Thai meanings", onSelect: () => setScreen("words") },
                  { id: "board", label: "LEADERBOARD", hint: "On-chain top 10", onSelect: () => setScreen("board") },
                  { id: "settings", label: "SETTINGS", hint: "Name, account, wallet, how to play", onSelect: () => setScreen("settings") },
                ]}
              />
            </>
          )}
          {screen === "modes" && (
            <>
              <MenuList
                title="SELECT MODE"
                items={[
                  { id: "story", label: "📜 STORY", hint: "Path map, difficulty, earn ★★★", onSelect: () => setScreen("story") },
                  { id: "quick", label: "⚡ QUICK PLAY", hint: "One classic 5-stage run", onSelect: () => void startPractice() },
                  { id: "coop", label: "🤝 CO-OP", hint: me?.coop ? "2–9 players vs a 20 HP golem" : "Online rooms are offline right now", disabled: !me?.coop, onSelect: () => setPhase("coop") },
                  { id: "online", label: "⚔️ ONLINE VERSUS", hint: me?.coop ? "2–9 players, last word standing" : "Online rooms are offline right now", disabled: !me?.coop, onSelect: () => setPhase("coop") },
                ]}
              />
          <button onClick={() => setScreen("title")} className="text-sm text-white/60 underline">
            ← Back
          </button>
            </>
          )}
          {screen === "story" && <StoryMap mageImg={OUTFITS[outfit].img} onPlay={(level, diff) => void startPractice(undefined, { level, diff })} onBack={() => setScreen("modes")} />}
          {screen === "shop" && (
            <>
          {progress && (
            <Wardrobe progress={progress} onChange={updateProgress} />
          )}
          {progress && (
            <UsdtPass
              owned={progress.owned.includes("golden")}
              onUnlock={() => { const p = loadProgress(); if (!p.owned.includes("golden")) updateProgress({ ...p, owned: [...p.owned, "golden"], equipped: "golden" }); }}
            />
          )}
          <button onClick={() => setScreen("title")} className="text-sm text-white/60 underline">
            ← Back
          </button>
            </>
          )}
          {screen === "words" && <WordBook onBack={() => setScreen("title")} />}
          {screen === "board" && (
            <>
          <Leaderboard board={board} me={arena.address} />
          <button onClick={() => setScreen("title")} className="text-sm text-white/60 underline">
            ← Back
          </button>
            </>
          )}
          {screen === "settings" && (
            <>
              <div className="pixel-panel flex flex-col gap-2 p-4">
                <div className="font-pixel text-lg text-cyan-300">⚙️ SETTINGS</div>
                <button onClick={() => setNameModal("edit")} className="pixel-btn bg-black/40 py-2 text-left font-bold text-white">
                  ✏️ Change name: <span className="text-yellow-300">{name}</span>
                </button>
                <div className="flex flex-col gap-2 bg-black/40 p-3">
                  <div className="flex items-center justify-between font-bold">
                    <span>🔊 Sound</span>
                    <button onClick={() => setSound({ muted: !sound.muted })} className={`pixel-btn px-3 py-1 text-sm ${sound.muted ? "bg-red-500 text-white" : "bg-green-400 text-black"}`}>
                      {sound.muted ? "OFF" : "ON"}
                    </button>
                  </div>
                  {([["music", "🎵 Music"], ["sfx", "✨ Effects"]] as const).map(([k, label]) => (
                    <label key={k} className={`flex items-center gap-3 text-sm ${sound.muted ? "opacity-40" : ""}`}>
                      <span className="w-20">{label}</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(sound[k] * 100)}
                        disabled={sound.muted}
                        onChange={(e) => setSound({ [k]: Number(e.target.value) / 100 })}
                        onPointerUp={() => k === "sfx" && sfx("correct")}
                        className="flex-1 accent-yellow-300"
                      />
                      <span className="w-8 text-right text-white/60">{Math.round(sound[k] * 100)}</span>
                    </label>
                  ))}
                </div>
                <button onClick={() => { localStorage.removeItem("wca:tut"); setScreen("title"); }} className="pixel-btn bg-black/40 py-2 text-left font-bold text-white">
                  📖 Show tutorial again next game
                </button>
                <button onClick={() => { sessionStorage.removeItem("wca:intro"); setScreen("intro"); }} className="pixel-btn bg-black/40 py-2 text-left font-bold text-white">
                  🎬 Replay intro
                </button>
              </div>
          {(me?.google || me?.email) && (
            <div className="pixel-panel flex items-center justify-between gap-3 p-3 text-sm">
              {me.user ? (
                <>
                  <span className="flex items-center gap-2">
                    {me.user.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={me.user.image}
                        alt=""
                        className="h-7 w-7 rounded-sm"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <span>
                      Signed in{me.user.pid.startsWith("google:") ? " with Google" : " with email"}
                      <br />
                      <span className="text-xs text-white/60">
                        Your matches follow your account
                      </span>
                    </span>
                  </span>
                  <button
                    onClick={() => signOut({ redirectTo: "/" })}
                    className="text-xs underline"
                  >
                    Sign out
                  </button>
                </>
              ) : (
                <>
                  <span className="text-white/70">
                    Save progress across devices
                  </span>
                  <button
                    onClick={() => setScreen("login")}
                    className="pixel-btn bg-white px-3 py-2 text-sm font-black text-black"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          )}
          <details className="pixel-panel p-4 text-sm">
            <summary className="cursor-pointer font-bold text-white/80">
              ⛓️ Have a crypto wallet? Play fully on-chain
            </summary>
            <p className="mt-2 text-xs text-white/60">
              Sign 2 transactions on {arena.targetChain.name}: one to start
              (seeded start letter), one to record your chain. First player to
              use a word owns it.
            </p>
            <div className="mt-3 flex items-center justify-between gap-2">
              <appkit-button size="sm" balance="hide" />
              <button
                onClick={startOnChain}
                disabled={
                  !arena.isConnected || !arena.arena || phase === "starting"
                }
                className="pixel-btn bg-cyan-500 px-3 py-2 text-sm font-bold text-black disabled:opacity-40"
              >
                {phase === "starting" ? "Starting…" : "Play on-chain"}
              </button>
            </div>
            {arena.isConnected && !arena.arena && (
              <p className="mt-2 text-xs text-amber-300">
                Contract not deployed on {arena.targetChain.name} yet
              </p>
            )}
          </details>
          <button onClick={() => setScreen("title")} className="text-sm text-white/60 underline">
            ← Back
          </button>
            </>
          )}
          {phase === "starting" && (
            <TxWait
              status={txStatus}
              onCancel={() => {
                opRef.current++;
                setTxStatus(null);
                setPhase("menu");
              }}
            />
          )}
        </section>
      )}

      {phase === "playing" && (
        <section
          className={`relative flex flex-col gap-3 ${shake ? "animate-[shake_0.4s]" : ""}`}
        >
          {fx?.kind === "hurt" && (
            <div
              key={fx.id}
              className="pointer-events-none fixed inset-0 z-40 animate-[redflash_0.6s_ease-out] bg-red-600/40"
            />
          )}
          <div className="arena-frame relative overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/arena.png"
              alt=""
              className="pixel absolute inset-0 h-full w-full object-cover"
            />
            {fx?.kind === "hit" && (
              <div
                key={`w${fx.id}`}
                className="pointer-events-none absolute inset-0 z-10 animate-[whiteflash_0.35s_ease-out] bg-white/60"
              />
            )}
            <div className="kb-top relative z-20 p-3">
              <div className="flex items-center justify-between font-pixel text-[13px] text-white drop-shadow-[2px_2px_0_#07071a]">
                <span>
                  {isMini ? "👑" : "👾"} STAGE {rs.stage}/5 ·{" "}
                  {foe.name.toUpperCase()}
                </span>
                <span>
                  HP {bossHp}/{maxHp}
                </span>
              </div>
              <div className="mt-1 flex gap-[3px] border-2 border-black bg-black/70 p-[3px]">
                {Array.from({ length: maxHp }, (_, i) => (
                  <div
                    key={i}
                    className={`h-3 flex-1 transition-all duration-300 ${i < bossHp ? "bg-gradient-to-b from-pink-400 to-fuchsia-700" : "bg-white/10"}`}
                  />
                ))}
              </div>
              {isMini && (
                <div className="mt-1 flex items-center gap-2 font-pixel text-[12px] text-yellow-300 drop-shadow-[2px_2px_0_#07071a]">
                  <span>⚡ ARMOR BREAK</span>
                  {Array.from({ length: MINI_EVERY }, (_, i) => (
                    <span
                      key={i}
                      className={`h-2.5 w-5 border-2 border-black ${i < rs.charge ? "bg-yellow-300" : "bg-black/60"}`}
                    />
                  ))}
                  <span className="text-white/80">
                    every {MINI_EVERY}rd word hits
                  </span>
                </div>
              )}
            </div>
            <div className="kb-arena relative z-20 flex h-48 items-end justify-center gap-4 pb-3 sm:h-56">
              <div className="mb-2 self-end">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={OUTFITS[outfit].img}
                  alt=""
                  className={`pixel h-14 w-14 ${bossHit ? "animate-[cast_0.4s_ease-out]" : ""}`}
                />
              </div>
              <div className="relative flex flex-col items-center">
                <div
                  className="speech absolute -top-14 left-1/2 w-48 -translate-x-1/2 animate-[pop_0.3s_ease-out] text-center text-sm leading-snug"
                  key={taunt + (thinking ? "t" : "")}
                >
                  {thinking ? "Hmm…" : taunt}
                </div>
                {koStage !== null ? (
                  <div className="relative z-10">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={STAGES[koStage - 1].img}
                      alt=""
                      style={{
                        filter: STAGES[koStage - 1].filter || undefined,
                      }}
                      className="pixel h-24 w-24 animate-[ko_0.45s_ease-in_forwards]"
                    />
                  </div>
                ) : (
                  <div
                    key={`foe${rs.stage}`}
                    className="relative z-10 animate-[spawn_0.4s_ease-out]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={
                        isMini
                          ? bossHit
                            ? "/assets/golem-hit.png"
                            : "/assets/golem.png"
                          : foe.img
                      }
                      alt={foe.name}
                      style={{ filter: foe.filter || undefined }}
                      className={`pixel ${isMini ? "h-36 w-36" : "h-24 w-24"} ${bossHit && isMini ? "animate-[recoil_0.45s_ease-out]" : fx?.kind === "hurt" ? "animate-[lunge_0.5s_ease-out]" : thinking ? "animate-pulse" : "animate-[bob_1.6s_ease-in-out_infinite]"}`}
                    />
                  </div>
                )}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/assets/stage.png"
                  alt=""
                  className="pixel -mt-4 h-6 w-40 animate-[glow_2s_ease-in-out_infinite]"
                />
                {fx && (
                  <span
                    key={`d${fx.id}`}
                    className={`pointer-events-none absolute left-1/2 top-6 z-30 whitespace-nowrap font-pixel text-2xl drop-shadow-[3px_3px_0_#07071a] animate-[floatup_0.9s_ease-out_forwards] ${fx.kind === "hit" ? "text-yellow-300" : "text-red-400"}`}
                  >
                    {fx.text}
                  </span>
                )}
              </div>
            </div>
          </div>

          {rules.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {rules.map((r) => (
                <span
                  key={JSON.stringify(r)}
                  className="animate-[pop_0.35s_ease-out] rounded-md border-2 border-amber-400/60 bg-amber-400/15 px-3 py-1 text-sm font-bold text-amber-200"
                >
                  🚫 {ruleText(r)}
                </span>
              ))}
              <span className="self-center text-xs text-white/55">🔄 new curse in {curseIn(playerWords)}</span>
            </div>
          )}

          <div className="kb-chain pixel-panel flex min-h-20 flex-wrap content-start gap-2 p-3 text-lg">
            {chain.length === 0 && (
              <span className="text-base text-white/50">
                The chain is empty. You go first!
              </span>
            )}
            {chain.slice(-10).map((w, i, arr) => {
              const idx = chain.length - arr.length + i;
              const mine = idx % 2 === 0;
              const last = idx === chain.length - 1;
              return (
                <span
                  key={idx}
                  className={`rounded px-2 py-0.5 font-bold ${mine ? "bg-cyan-500/25 text-cyan-100" : "bg-fuchsia-500/25 text-fuchsia-100"} ${last ? "animate-[pop_0.35s_ease-out]" : ""}`}
                >
                  <TapWord word={w} />
                  {last && <span className="ml-1 rounded-sm bg-cyan-400 px-1 text-black">→ {nextLetter(w).toUpperCase()}</span>}
                </span>
              );
            })}
          </div>

          <div className="flex items-center justify-between">
            <div className="flex gap-1.5">
              {Array.from({ length: maxHearts }, (_, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={i}
                  src="/assets/heart.png"
                  alt=""
                  className={`pixel h-8 w-8 ${i < hearts ? "" : "opacity-25 grayscale"} ${i === hearts && fx?.kind === "hurt" ? "animate-[pop_0.4s_ease-out]" : ""}`}
                />
              ))}
            </div>
            <div
              className={`font-pixel text-2xl ${left < 5 ? "animate-pulse text-red-400" : "text-cyan-300"}`}
            >
              {left.toFixed(1)}s
            </div>
          </div>
          <div className="h-3 overflow-hidden rounded-sm border-2 border-black bg-white/10">
            <div
              className={`h-full ${left < 5 ? "bg-red-500" : "bg-cyan-400"}`}
              style={{ width: `${thinking || tut !== null ? 100 : timePct}%` }}
            />
          </div>

          <form onSubmit={submitWord} className="flex items-stretch gap-2">
            <div className="flex flex-col items-center justify-center rounded-md bg-cyan-400 px-3 text-black">
              <span className="text-[10px] font-bold leading-none">START</span>
              <span className="text-3xl font-black uppercase leading-none">
                {needLetter}
              </span>
            </div>
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => {
                sfx("click");
                setInput(e.target.value.replace(/[^a-zA-Z]/g, ""));
              }}
              placeholder={`${needLetter.toUpperCase()}…`}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="send"
              className="min-w-0 flex-1 rounded-md border-2 border-white/20 bg-black/40 px-4 py-3 text-2xl font-bold outline-none focus:border-cyan-400"
            />
            <button
              disabled={thinking || !input}
              className="pixel-btn bg-fuchsia-500 px-4 text-lg font-black text-white disabled:opacity-40"
            >
              {thinking ? "…" : "⚔️"}
            </button>
          </form>
          {hint && (
            <p className="animate-[pop_0.3s_ease-out] text-center text-base font-bold text-red-300">
              {hint}
              {suggest && (
                <>
                  {" · did you mean "}
                  <button
                    type="button"
                    onClick={() => {
                      setInput(suggest);
                      setHint(null);
                      setSuggest(null);
                      inputRef.current?.focus({ preventScroll: true });
                    }}
                    className="border-b-2 border-dashed border-yellow-300 text-yellow-300"
                  >
                    {suggest}
                  </button>
                  ?
                </>
              )}
            </p>
          )}
          <div className="kb-hide flex items-center justify-between text-xs text-white/50">
            <span className="flex items-center gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={OUTFITS[outfit].img} alt="" className="pixel h-6 w-6" />
              {mode === "chain" && matchId != null
                ? `Match #${matchId.toString()}`
                : name}
            </span>
            <button
              type="button"
              className="underline"
              onClick={() => setTut(0)}
            >
              How to play
            </button>
          </div>

          {splash && tut === null && (
            <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-black/50">
              <div className="animate-[slam_1.1s_ease-out_forwards] text-center font-pixel drop-shadow-[4px_4px_0_#07071a]">
                <div className="text-lg text-cyan-300">ROUND START</div>
                <div className="text-6xl text-fuchsia-400">FIGHT!</div>
              </div>
            </div>
          )}
          {stageBanner !== null && (
            <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center">
              <div className="animate-[slam_1.3s_ease-out_forwards] text-center font-pixel drop-shadow-[4px_4px_0_#07071a]">
                <div className="text-lg text-cyan-300">
                  STAGE {stageBanner}/5
                </div>
                <div
                  className={`${stageBanner > MOBS ? "text-5xl text-yellow-300" : "text-4xl text-fuchsia-300"}`}
                >
                  {stageBanner > MOBS
                    ? "⚠ MINI-BOSS!"
                    : STAGES[stageBanner - 1].name}
                </div>
              </div>
            </div>
          )}
          {tut !== null && (
            <Tutorial
              step={tut}
              letter={needLetter}
              onNext={() => {
                if (tut >= TUT.length - 1) {
                  setTut(null);
                  localStorage.setItem("wca:tut", "1");
                  setDeadline(Date.now() + secs * 1000);
                  setNow(Date.now());
                  setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 50);
                } else setTut(tut + 1);
              }}
            />
          )}
        </section>
      )}

      {(phase === "over" || phase === "submitting" || phase === "done") && (
        <section className="flex flex-col gap-4 text-center">
          <div className="pixel-panel p-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={won ? "/assets/golem-hit.png" : "/assets/golem.png"}
              alt=""
              className={`pixel mx-auto h-28 w-28 ${won ? "rotate-12 opacity-70" : ""}`}
            />
            <h2 className="mt-2 font-pixel text-2xl">
              {story ? `${story.level}. ${LEVELS[story.level - 1].name} · ` : ""}
              {won ? "CLEARED!" : `Fell at stage ${rs.stage}/5`}
            </h2>
            {story && won && lastStars !== null && (
              <div className="mt-2 flex justify-center gap-2 text-5xl">
                {[1, 2, 3].map((k) => (
                  <span
                    key={k}
                    className={`animate-[pop_0.4s_ease-out_both] ${k <= lastStars ? "text-yellow-300 drop-shadow-[3px_3px_0_#07071a]" : "text-white/20"}`}
                    style={{ animationDelay: `${k * 0.25}s` }}
                  >
                    ★
                  </span>
                ))}
              </div>
            )}
            <p className="mt-1 text-white/70">
              {playerWords} words played
              {isMini && !won ? ` · golem HP ${bossHp}/${MINI_HP}` : ""}
            </p>
            {earned !== null && (
              <p className="mt-2 animate-[pop_0.4s_ease-out] text-2xl font-black text-yellow-300">
                +{earned} 🪙
              </p>
            )}
            {onchainScore && (
              <p className="mt-3 text-lg font-bold text-fuchsia-300">
                On-chain score: {onchainScore.score} ({onchainScore.newWords}{" "}
                new words owned)
              </p>
            )}
          </div>

          {mode === "chain" && phase !== "done" && (
            <button
              onClick={submitOnChain}
              disabled={phase === "submitting" || chain.length === 0}
              className="rounded-xl bg-fuchsia-500 py-4 text-lg font-bold disabled:opacity-40"
            >
              {phase === "submitting"
                ? "Recording on-chain…"
                : chain.length === 0
                  ? "No words to record"
                  : "⛓️ Record result on KUB Chain"}
            </button>
          )}

          {phase === "submitting" && (
            <TxWait
              status={txStatus}
              onCancel={() => {
                opRef.current++;
                setTxStatus(null);
                setPhase("over");
              }}
            />
          )}

          <div className="space-y-1 text-xs text-white/60">
            {startTx && (
              <a
                className="block underline"
                href={explorerTx(arena.targetChain.id as number, startTx)}
                target="_blank"
                rel="noreferrer"
              >
                startMatch tx {short(startTx)}
              </a>
            )}
            {submitTx && (
              <a
                className="block underline"
                href={explorerTx(arena.targetChain.id as number, submitTx)}
                target="_blank"
                rel="noreferrer"
              >
                submitMatch tx {short(submitTx)}
              </a>
            )}
          </div>

          {story && mode === "practice" && (
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => void startPractice(undefined, won && story.level < LEVELS.length ? { level: story.level + 1, diff: story.diff } : story)}
                className="pixel-btn btn-pink py-3 font-pixel text-lg text-white"
              >
                {won && story.level < LEVELS.length ? "NEXT LEVEL ▶" : "RETRY ↻"}
              </button>
              <button
                onClick={() => {
                  setPhase("menu");
                  setScreen("story");
                }}
                className="pixel-btn bg-cyan-400 py-3 font-pixel text-lg text-black"
              >
                🗺 MAP
              </button>
            </div>
          )}
          {(phase === "done" || mode === "practice") && (
            <button
              onClick={() => {
                setPhase("menu");
                setScreen("title");
              }}
              className="rounded-xl border border-white/15 py-3 font-semibold"
            >
              {story ? "Main menu" : "Play again"}
            </button>
          )}
          {mode === "practice" && duelActive && (
            <div className="pixel-panel p-4 text-center">
              <div className="font-pixel text-lg text-yellow-300">
                {duelScore > duelActive.score
                  ? "🏆 YOU WIN THE DUEL!"
                  : duelScore === duelActive.score
                    ? "🤝 IT'S A TIE"
                    : "💀 DUEL LOST"}
              </div>
              <p className="mt-1 text-base">
                You {duelScore} vs {duelActive.from} {duelActive.score}
              </p>
            </div>
          )}
          {mode === "practice" && chain.length > 0 && (
            <button
              onClick={challenge}
              className="pixel-btn bg-yellow-400 py-3 font-pixel text-lg text-black"
            >
              ⚔️ Challenge a friend ({duelScore} pts)
            </button>
          )}
          {shareMsg && (
            <p className="-mt-2 text-sm font-bold text-yellow-300">
              {shareMsg}
            </p>
          )}
          {mode === "practice" && (
            <div className="pixel-panel p-3 text-sm">
              {save.state === "saving" && (
                <p className="animate-pulse">
                  ⛓️ Saving your match to {arena.targetChain.name}…
                </p>
              )}
              {save.state === "saved" && (
                <>
                  <p className="font-bold text-green-300">
                    ✅ Saved on-chain: {save.score} pts
                    {save.newWords
                      ? ` · you now own ${save.newWords} new words`
                      : ""}
                  </p>
                  {save.tx && (
                    <a
                      className="text-xs underline"
                      href={explorerTx(arena.targetChain.id as number, save.tx)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View transaction {short(save.tx)}
                    </a>
                  )}
                  {save.tx && <SolanaStamp kubTx={save.tx} score={save.score ?? 0} />}
                </>
              )}
              {save.state === "error" && (
                <p className="text-red-300">
                  Couldn’t save on-chain: {save.msg}{" "}
                  <button
                    className="underline"
                    onClick={() => saveGuest(chain)}
                  >
                    Retry
                  </button>
                </p>
              )}
              {(save.state === "off" ||
                (save.state === "idle" && chain.length === 0)) && (
                <p className="text-xs text-white/60">
                  This match wasn’t recorded on-chain.
                </p>
              )}
            </div>
          )}
        </section>
      )}
      {nameModal && (
        <NameModal
          initial={name}
          onClose={nameModal === "edit" ? () => setNameModal(null) : undefined}
          onSave={(n) => {
            setName(n);
            localStorage.setItem("wca:name", n);
            localStorage.setItem("wca:named", "1");
            const first = nameModal === "first";
            setNameModal(null);
            if (first) setScreen("modes");
          }}
        />
      )}
    </div>
  );
}

function Leaderboard({
  board,
  me,
}: {
  board: { player: string; name?: string | null; score: number }[];
  me?: string;
}) {
  return (
    <div className="pixel-panel p-4">
      <h3 className="mb-2 font-pixel text-base text-yellow-300">
        🏆 On-chain leaderboard
      </h3>
      {board.length === 0 ? (
        <p className="text-xs text-white/40">No scores yet. Be the first!</p>
      ) : (
        <ol className="space-y-1 text-sm">
          {board.map((e, i) => (
            <li
              key={e.player}
              className={`flex justify-between font-mono ${me && e.player.toLowerCase() === me.toLowerCase() ? "text-cyan-300" : ""}`}
            >
              <span>
                {i + 1}. {e.name ?? short(e.player)}
              </span>
              <span>{e.score}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const TUT = [
  {
    icon: "🔤",
    title: "Start with this letter",
    body: (l: string) =>
      `Type any English word that starts with "${l.toUpperCase()}". The big cyan box always shows the letter you need.`,
  },
  {
    icon: "🔗",
    title: "Roll the next letter",
    body: () =>
      "Every word rolls a random letter (shown as → X after it). Your next word must start with that letter. The curse rule changes every 3 words.",
  },
  {
    icon: "⚔️",
    title: "5 stages",
    body: () =>
      "Stages 1–4: each monster falls to one valid word. Stage 5: the armored Lexicon Golem only takes a hit on every 3rd word. Long words (7+) crit!",
  },
  {
    icon: "🚫",
    title: "Watch the banned rules",
    body: () =>
      "After each turn the golem bans something new (a letter, an ending, a short word). Yellow tags show what is banned.",
  },
  {
    icon: "⏰",
    title: "Beat the clock",
    body: () =>
      "If the timer runs out the golem hits you. 3 hearts, then game over. Ready?",
  },
];

function Tutorial({
  step,
  letter,
  onNext,
}: {
  step: number;
  letter: string;
  onNext: () => void;
}) {
  const t = TUT[step];
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
      onClick={onNext}
    >
      <div
        className="pixel-panel w-full max-w-sm animate-[pop_0.3s_ease-out] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-4xl">{t.icon}</div>
        <h3 className="mt-2 text-xl font-black text-cyan-300">{t.title}</h3>
        <p className="mt-2 text-base leading-relaxed text-white/90">
          {t.body(letter)}
        </p>
        <div className="mt-4 flex items-center justify-between">
          <div className="flex gap-1">
            {TUT.map((_, i) => (
              <span
                key={i}
                className={`h-2 w-4 rounded-sm ${i === step ? "bg-cyan-400" : "bg-white/20"}`}
              />
            ))}
          </div>
          <button
            onClick={onNext}
            className="pixel-btn bg-fuchsia-500 px-5 py-2 text-lg font-black"
          >
            {step === TUT.length - 1 ? "FIGHT!" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}

function TxWait({
  status,
  onCancel,
}: {
  status: string | null;
  onCancel: () => void;
}) {
  return (
    <div className="-mt-2 flex items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-2 text-xs text-white/70">
      <span className="animate-pulse">{status ?? "Working…"}</span>
      <button onClick={onCancel} className="shrink-0 underline">
        Cancel
      </button>
    </div>
  );
}

function shortErr(e: unknown): string {
  const m =
    (e as { shortMessage?: string; message?: string })?.shortMessage ??
    (e as Error)?.message ??
    String(e);
  return m.length > 160 ? m.slice(0, 160) + "…" : m;
}
