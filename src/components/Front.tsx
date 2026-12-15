"use client";

import { useEffect, useState } from "react";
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
export function StoryMap({ onPlay, onBack }: { onPlay: (level: number, diff: Diff) => void; onBack: () => void }) {
  const [diff, setDiff] = useState<Diff>(() => ((typeof window !== "undefined" && (localStorage.getItem("wca:diff") as Diff)) || "normal"));
  const [stars] = useState(() => (typeof window !== "undefined" ? loadStars() : { easy: {}, normal: {}, hard: {} }));
  const total = Object.values(stars[diff]).reduce((a, b) => a + b, 0);
  const pick = (d: Diff) => {
    setDiff(d);
    localStorage.setItem("wca:diff", d);
  };
  // zig-zag positions (percent) for a path feel
  const pos = LEVELS.map((_, i) => ({ x: [18, 50, 82, 50][i % 4], y: 6 + i * 12 }));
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
      <div className="arena-frame relative h-[34rem] overflow-hidden bg-[#10102a]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/stars.png" alt="" className="pixel absolute inset-0 h-full w-full object-cover opacity-60" />
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
          <polyline points={pos.map((p) => `${p.x},${p.y + 4}`).join(" ")} fill="none" stroke="#7a5cd6" strokeWidth="1.6" strokeDasharray="2 1.5" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 6 }} />
        </svg>
        {LEVELS.map((lv, i) => {
          const n = i + 1;
          const open = unlocked(stars, diff, n);
          const st = stars[diff][n] ?? 0;
          const next = open && !st;
          return (
            <button
              key={n}
              disabled={!open}
              onClick={() => onPlay(n, diff)}
              style={{ left: `${pos[i].x}%`, top: `${pos[i].y}%` }}
              className="absolute flex -translate-x-1/2 flex-col items-center disabled:cursor-not-allowed"
            >
              <span className={`flex h-14 w-14 items-center justify-center border-4 text-2xl ${open ? (st ? "border-yellow-300 bg-[#2a1a5e]" : "border-cyan-300 bg-[#1d1d4a]") : "border-white/20 bg-black/60 grayscale"} ${next ? "animate-[pulseglow_1.6s_ease-in-out_infinite]" : ""}`} style={{ boxShadow: "4px 4px 0 #07071a" }}>
                {open ? lv.icon : "🔒"}
              </span>
              <span className="mt-1 whitespace-nowrap bg-black/60 px-1 font-pixel text-[11px]">
                {n}. {lv.name}
              </span>
              <span className="text-xs tracking-tight">
                {[1, 2, 3].map((k) => (
                  <span key={k} className={k <= st ? "text-yellow-300" : "text-white/25"}>
                    ★
                  </span>
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-center text-xs text-white/55">Clear a level to unlock the next. ★★★ = no hearts lost.</p>
      <button onClick={onBack} className="text-sm text-white/60 underline">
        ← Back
      </button>
    </div>
  );
}

/** Login screen after the intro: Google, email + password, or guest. */
export function LoginScreen({ google, email, onGoogle, onSignedIn, onGuest }: { google: boolean; email: boolean; onGoogle: () => void; onSignedIn: () => void; onGuest: () => void }) {
  const [mode, setMode] = useState<"pick" | "signin" | "signup">("pick");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      if (mode === "signup") {
        const r = await fetch("/api/account/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) }).then((x) => x.json());
        if (r.error) throw new Error(r.error);
      }
      const { signIn } = await import("next-auth/react");
      const res = await signIn("email", { email: form.email, password: form.password, redirect: false });
      if (!res || res.error) throw new Error(mode === "signup" ? "Account created, but sign-in failed. Try signing in." : "Wrong email or password");
      if (mode === "signup" && form.name.trim()) localStorage.setItem("wca:name", form.name.trim().slice(0, 16));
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
        <div className="mt-3 font-pixel text-lg text-cyan-300">{mode === "pick" ? "WHO'S PLAYING?" : mode === "signin" ? "SIGN IN" : "CREATE ACCOUNT"}</div>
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
            <button onClick={() => setMode("signin")} className="pixel-btn bg-cyan-400 py-4 text-lg font-bold text-black">
              ✉️ Sign in with email
            </button>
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
          <input className={field} type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} placeholder="Password (6+ characters)" minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          {err && <p className="text-center font-bold text-red-300">{err}</p>}
          <button disabled={busy} className="pixel-btn btn-pink py-3 font-pixel text-xl text-white disabled:opacity-50">
            {busy ? "…" : mode === "signup" ? "CREATE ACCOUNT" : "SIGN IN"}
          </button>
          <button type="button" onClick={() => { setErr(null); setMode(mode === "signin" ? "signup" : "signin"); }} className="text-sm text-cyan-300 underline">
            {mode === "signin" ? "New here? Create an account" : "Have an account? Sign in"}
          </button>
          <button type="button" onClick={() => setMode("pick")} className="text-sm text-white/60 underline">
            ← Back
          </button>
        </form>
      )}
    </div>
  );
}
