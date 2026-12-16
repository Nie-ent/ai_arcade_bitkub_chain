"use client";

import { useEffect, useRef, useState } from "react";
import { MAP_H, MAP_NODES, MAP_W } from "@/art/pixel";
import { DIFFS, LEVELS, type Diff, loadStars, unlocked } from "@/lib/story";

/** Opening animation: logo slams in, golem rises, PRESS START blinks. Tap / any key to continue. */
export function Intro({ onDone }: { onDone: () => void }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 1600);
    const key = () => onDone();
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", key);
    };
  }, [onDone]);
  return (
    <button onClick={onDone} className="fixed inset-0 z-[60] flex flex-col items-center justify-center overflow-hidden bg-[#07071a] text-center" aria-label="Start">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/assets/arena.png" alt="" className="pixel absolute inset-0 h-full w-full animate-[introbg_2.4s_ease-out_forwards] object-cover opacity-0" />
      <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/80" />
      <div className="relative flex flex-col items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/logo.png" alt="Word Chain Arena" className="pixel w-72 max-w-[80vw] animate-[introlog_0.9s_cubic-bezier(.2,1.6,.4,1)_0.25s_both]" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/golem.png" alt="" className="pixel mt-4 h-40 w-40 animate-[introgolem_1s_ease-out_0.9s_both]" />
        <div className={`mt-6 font-pixel text-xl text-yellow-300 drop-shadow-[3px_3px_0_#07071a] ${ready ? "animate-[blink_1s_steps(2)_infinite]" : "opacity-0"}`}>
          PRESS START
        </div>
        <div className="mt-2 text-xs text-white/40">tap anywhere</div>
      </div>
    </button>
  );
}

export type MenuItem = { id: string; label: string; hint?: string; disabled?: boolean; onSelect: () => void };

/** Console-style vertical menu: arrow keys / W,S to move, Enter / Space to pick, tap works too. */
export function MenuList({ items, title }: { items: MenuItem[]; title?: string }) {
  const [sel, setSel] = useState(() => Math.max(0, items.findIndex((i) => !i.disabled)));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      const step = (d: number) => {
        e.preventDefault();
        setSel((s) => {
          let n = s;
          for (let i = 0; i < items.length; i++) {
            n = (n + d + items.length) % items.length;
            if (!items[n].disabled) return n;
          }
          return s;
        });
      };
      if (e.key === "ArrowDown" || e.key === "s") step(1);
      else if (e.key === "ArrowUp" || e.key === "w") step(-1);
      else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const it = items[sel];
        if (it && !it.disabled) it.onSelect();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, sel]);
  return (
    <div className="pixel-panel p-4">
      {title && <div className="mb-3 text-center font-pixel text-lg text-cyan-300">{title}</div>}
      <ul className="flex flex-col gap-2">
        {items.map((it, i) => (
          <li key={it.id}>
            <button
              disabled={it.disabled}
              onMouseEnter={() => !it.disabled && setSel(i)}
              onClick={() => {
                setSel(i);
                it.onSelect();
              }}
              className={`group flex w-full items-center gap-3 border-2 px-3 py-3 text-left transition-colors disabled:opacity-35 ${sel === i ? "border-yellow-300 bg-yellow-300/10" : "border-transparent bg-black/20"}`}
            >
              <span className={`font-pixel text-xl text-yellow-300 ${sel === i ? "animate-[nudge_0.6s_ease-in-out_infinite]" : "opacity-0"}`}>▶</span>
              <span className="flex-1">
                <span className={`block font-pixel text-2xl tracking-wide ${sel === i ? "text-white" : "text-white/75"}`}>{it.label}</span>
                {it.hint && <span className="block text-xs text-white/55">{it.hint}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Winding path of level nodes with stars; locked until the previous one is cleared. */
export function StoryMap({ onPlay, onBack, mageImg = "/assets/mage.png" }: { onPlay: (level: number, diff: Diff) => void; onBack: () => void; mageImg?: string }) {
  const [diff, setDiff] = useState<Diff>(() => ((typeof window !== "undefined" && (localStorage.getItem("wca:diff") as Diff)) || "normal"));
  const [stars] = useState(() => (typeof window !== "undefined" ? loadStars() : { easy: {}, normal: {}, hard: {} }));
  const total = Object.values(stars[diff]).reduce((a, b) => a + b, 0);
  const pick = (d: Diff) => {
    setDiff(d);
    localStorage.setItem("wca:diff", d);
  };
  // the mage stands on the furthest unlocked level
  let current = 1;
  for (let n = 1; n <= LEVELS.length; n++) if (unlocked(stars, diff, n)) current = n;
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current?.querySelector(`[data-level="${current}"]`) as HTMLElement | null;
    el?.scrollIntoView({ block: "center" });
  }, [current, diff]);
  return (
    <div className="flex flex-col gap-3">
      <div className="pixel-panel p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-pixel text-lg text-cyan-300">📜 STORY</span>
          <span className="font-pixel text-sm text-yellow-300">★ {total}/{LEVELS.length * 3}</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(DIFFS) as Diff[]).map((d) => (
            <button key={d} onClick={() => pick(d)} className={`pixel-btn py-2 font-pixel text-sm ${diff === d ? (d === "hard" ? "bg-red-500 text-white" : d === "easy" ? "bg-green-400 text-black" : "bg-cyan-400 text-black") : "bg-black/40 text-white/70"}`}>
              {DIFFS[d].label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-center text-xs text-white/60">{DIFFS[diff].blurb}</p>
      </div>
      <div ref={scroller} className="arena-frame relative max-h-[68vh] overflow-y-auto overscroll-contain">
        <div className="relative w-full" style={{ aspectRatio: `${MAP_W} / ${MAP_H}` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/map.png" alt="" className="pixel absolute inset-0 h-full w-full" />
          {LEVELS.map((lv, i) => {
            const n = i + 1;
            const open = unlocked(stars, diff, n);
            const st = stars[diff][n] ?? 0;
            const here = n === current;
            const p = MAP_NODES[i];
            const left = p.x < MAP_W / 2;
            return (
              <div key={n} data-level={n} className="absolute" style={{ left: `${(p.x / MAP_W) * 100}%`, top: `${(p.y / MAP_H) * 100}%` }}>
                {here && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={mageImg} alt="" className="pixel pointer-events-none absolute bottom-6 left-1/2 z-20 h-12 w-12 -translate-x-1/2 animate-[bob_1s_ease-in-out_infinite]" />
                )}
                <button
                  disabled={!open}
                  onClick={() => onPlay(n, diff)}
                  aria-label={`Level ${n}: ${lv.name}`}
                  className={`relative z-10 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-4 font-pixel text-xl ${open ? (st ? "border-yellow-300 bg-[#2a1a5e] text-yellow-300" : "border-cyan-300 bg-[#1d1d4a] text-white") : "border-[#07071a] bg-[#34345a] text-white/40"} ${here ? "animate-[pulseglow_1.4s_ease-in-out_infinite]" : ""}`}
                  style={{ boxShadow: "3px 3px 0 #07071a" }}
                >
                  {open ? n : "🔒"}
                </button>
                <div className={`pointer-events-none absolute top-0 z-10 -translate-y-1/2 whitespace-nowrap ${left ? "left-8" : "right-8 text-right"}`}>
                  <div className={`border-2 border-[#07071a] px-1.5 py-0.5 font-pixel text-[12px] ${open ? "bg-[#141433]/90 text-white" : "bg-black/70 text-white/45"}`} style={{ boxShadow: "2px 2px 0 #07071a" }}>
                    {lv.icon} {lv.name}
                  </div>
                  <div className="text-sm leading-none drop-shadow-[1px_1px_0_#07071a]">
                    {[1, 2, 3].map((k) => (
                      <span key={k} className={k <= st ? "text-yellow-300" : "text-white/35"}>
                        ★
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <p className="text-center text-xs text-white/55">Clear a level to unlock the next. ★★★ = no hearts lost.</p>
      <button onClick={onBack} className="text-sm text-white/60 underline">
        ← Back
      </button>
    </div>
  );
}

/** Login screen after the intro: Google, email + password, or guest. */
export function LoginScreen({ google, email, reset, onGoogle, onSignedIn, onGuest }: { google: boolean; email: boolean; reset?: boolean; onGoogle: () => void; onSignedIn: () => void; onGuest: () => void }) {
  const [mode, setMode] = useState<"pick" | "signin" | "signup" | "forgot">("pick");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const go = (m: typeof mode) => {
    setErr(null);
    setInfo(null);
    setMode(m);
  };
  const mail = async (kind: "recover" | "resend") => {
    if (!form.email.includes("@")) return setErr("Type your email first");
    setBusy(true);
    setErr(null);
    await fetch("/api/account/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, email: form.email }) }).catch(() => null);
    setBusy(false);
    setInfo(kind === "recover" ? `If ${form.email} has an account, a reset link is on its way. Check your inbox (and spam).` : `If ${form.email} is waiting for confirmation, a new link is on its way.`);
    if (kind === "recover") setMode("signin");
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "forgot") return void mail("recover");
    setBusy(true);
    setErr(null);
    setInfo(null);
    try {
      if (mode === "signup") {
        const r = await fetch("/api/account/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) }).then((x) => x.json());
        if (r.error) throw new Error(r.error);
        if (form.name.trim()) localStorage.setItem("wca:name", form.name.trim().slice(0, 16));
        if (r.confirm) {
          setMode("signin");
          setInfo(`Almost there! We sent a confirmation link to ${form.email}. Click it, then sign in here.`);
          return;
        }
      }
      const { signIn } = await import("next-auth/react");
      const res = await signIn("email", { email: form.email, password: form.password, redirect: false });
      if (!res || res.error)
        throw new Error(mode === "signup" ? "Account created, but sign-in failed. Try signing in." : reset ? "Wrong email or password, or the email isn't confirmed yet." : "Wrong email or password");
      onSignedIn();
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const field = "w-full border-2 border-cyan-400/60 bg-black/50 px-3 py-3 text-lg outline-none focus:border-yellow-300";
  return (
    <div className="flex flex-col gap-4">
      <div className="pixel-panel p-5 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/logo.png" alt="Word Chain Arena" className="pixel mx-auto w-56" />
        <div className="mt-3 font-pixel text-lg text-cyan-300">{mode === "pick" ? "WHO'S PLAYING?" : mode === "signin" ? "SIGN IN" : mode === "forgot" ? "FORGOT PASSWORD" : "CREATE ACCOUNT"}</div>
        <p className="mt-1 text-sm text-white/60">Sign in to keep your progress on every device, or jump in as a guest.</p>
      </div>
      {mode === "pick" ? (
        <div className="flex flex-col gap-3">
          {google && (
            <button onClick={onGoogle} className="pixel-btn flex items-center justify-center gap-3 bg-white py-4 text-lg font-bold text-black">
              <span className="text-2xl font-black text-[#4285F4]">G</span> Continue with Google
            </button>
          )}
          {email && (
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => go("signin")} className="pixel-btn bg-cyan-400 py-4 text-lg font-bold text-black">
                ✉️ Sign in
              </button>
              <button onClick={() => go("signup")} className="pixel-btn bg-yellow-300 py-4 text-lg font-bold text-black">
                ✨ Create account
              </button>
            </div>
          )}
          <button onClick={onGuest} className="pixel-btn btn-pink py-4 font-pixel text-xl text-white">
            ▶ PLAY AS GUEST
          </button>
          <p className="text-center text-xs text-white/45">Guests can sign in later from Settings.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="pixel-panel flex flex-col gap-3 p-4">
          {mode === "signup" && <input className={field} placeholder="Display name" value={form.name} maxLength={16} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
          <input className={field} type="email" autoComplete="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          {mode !== "forgot" && (
            <input className={field} type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} placeholder="Password (6+ characters)" minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          )}
          {mode === "forgot" && <p className="text-sm text-white/70">We&apos;ll email you a link to set a new password.</p>}
          {info && <p className="border-2 border-green-400/60 bg-green-950/50 p-2 text-center text-sm text-green-200">{info}</p>}
          {err && <p className="text-center font-bold text-red-300">{err}</p>}
          <button disabled={busy} className="pixel-btn btn-pink py-3 font-pixel text-xl text-white disabled:opacity-50">
            {busy ? "…" : mode === "signup" ? "CREATE ACCOUNT" : mode === "forgot" ? "SEND RESET LINK" : "SIGN IN"}
          </button>
          {mode === "signin" && reset && (
            <div className="flex justify-between text-sm">
              <button type="button" onClick={() => go("forgot")} className="text-yellow-300 underline">Forgot password?</button>
              <button type="button" disabled={busy} onClick={() => void mail("resend")} className="text-white/60 underline">Resend confirmation</button>
            </div>
          )}
          <button type="button" onClick={() => go(mode === "signup" ? "signin" : "signup")} className="text-sm text-cyan-300 underline">
            {mode === "signup" ? "Have an account? Sign in" : "New here? Create an account"}
          </button>
          <button type="button" onClick={() => go("pick")} className="text-sm text-white/60 underline">
            ← Back
          </button>
        </form>
      )}
    </div>
  );
}
