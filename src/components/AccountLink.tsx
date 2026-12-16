"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type State = { kind: "loading" } | { kind: "confirmed" } | { kind: "reset"; token: string } | { kind: "done" } | { kind: "error"; text: string };

/** Landing page for Supabase email links: sign-up confirmation, or a password reset (tokens arrive in the URL hash). */
export default function AccountLink() {
  const [s, setS] = useState<State>({ kind: "loading" });
  const [pw, setPw] = useState({ a: "", b: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const read = useRef<State | null>(null);
  useEffect(() => {
    // read the link once (effects can run twice), then drop the tokens from the address bar
    if (read.current) return setS(read.current);
    const h = new URLSearchParams(window.location.hash.slice(1));
    const q = new URLSearchParams(window.location.search);
    if (window.location.hash) history.replaceState(null, "", window.location.pathname);
    const bad = h.get("error_description") ?? q.get("error_description");
    const next: State = bad
      ? { kind: "error", text: /expired|invalid/i.test(bad) ? "This link has expired or was already used. Ask for a new one from the sign-in screen." : bad }
      : h.get("type") === "recovery" && h.get("access_token")
        ? { kind: "reset", token: h.get("access_token")! }
        : { kind: "confirmed" };
    read.current = next;
    queueMicrotask(() => setS(next));
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (s.kind !== "reset") return;
    if (pw.a !== pw.b) return setErr("The two passwords don't match");
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/account/password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: s.token, password: pw.a }) })
      .then((x) => x.json())
      .catch(() => ({ error: "Network error, try again" }));
    setBusy(false);
    if (r.error) setErr(r.error);
    else setS({ kind: "done" });
  };

  const field = "w-full border-2 border-cyan-400/60 bg-black/50 px-3 py-3 text-lg outline-none focus:border-yellow-300";
  const home = (
    <Link href="/" className="pixel-btn btn-pink block py-3 text-center font-pixel text-xl text-white">
      ▶ GO SIGN IN
    </Link>
  );
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <div className="pixel-panel p-5 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/logo.png" alt="Word Chain Arena" className="pixel mx-auto w-56" />
      </div>
      {s.kind === "loading" && <p className="text-center text-white/60">…</p>}
      {s.kind === "confirmed" && (
        <div className="pixel-panel flex flex-col gap-3 p-5 text-center">
          <div className="font-pixel text-2xl text-green-300">✓ EMAIL CONFIRMED</div>
          <p className="text-white/80">Your account is ready. Sign in with your email and password.</p>
          {home}
        </div>
      )}
      {s.kind === "done" && (
        <div className="pixel-panel flex flex-col gap-3 p-5 text-center">
          <div className="font-pixel text-2xl text-green-300">✓ PASSWORD CHANGED</div>
          <p className="text-white/80">Sign in with your new password.</p>
          {home}
        </div>
      )}
      {s.kind === "error" && (
        <div className="pixel-panel flex flex-col gap-3 p-5 text-center">
          <div className="font-pixel text-xl text-red-300">LINK NOT VALID</div>
          <p className="text-white/80">{s.text}</p>
          {home}
        </div>
      )}
      {s.kind === "reset" && (
        <form onSubmit={save} className="pixel-panel flex flex-col gap-3 p-4">
          <div className="text-center font-pixel text-lg text-cyan-300">NEW PASSWORD</div>
          <input className={field} type="password" autoComplete="new-password" placeholder="New password (6+ characters)" minLength={6} value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} required />
          <input className={field} type="password" autoComplete="new-password" placeholder="Type it again" minLength={6} value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} required />
          {err && <p className="text-center font-bold text-red-300">{err}</p>}
          <button disabled={busy} className="pixel-btn btn-pink py-3 font-pixel text-xl text-white disabled:opacity-50">
            {busy ? "…" : "SAVE PASSWORD"}
          </button>
        </form>
      )}
    </div>
  );
}
