"use client";

import { useEffect, useMemo, useState } from "react";
import { loadVocab, saveVocab, type VocabEntry } from "@/lib/vocab";

/** 📖 Word book: the words from your games with Thai meanings (fetched once, then kept on this device). */
export function WordBook({ onBack }: { onBack: () => void }) {
  const [list, setList] = useState<VocabEntry[]>(() => (typeof window === "undefined" ? [] : loadVocab()));
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "mine">("all");
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  // Fetch Thai meanings for words that don't have one yet (30 at a time).
  useEffect(() => {
    const need = list.filter((e) => !e.th).slice(0, 30).map((e) => e.w);
    if (!need.length) return;
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading flag for the fetch below
    setLoading(true);
    fetch("/api/vocab", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ words: need }) })
      .then((r) => r.json())
      .then((d: { glosses?: Record<string, { th: string; pos: string; ex: string } | null> }) => {
        if (!live || !d.glosses) return;
        const g = d.glosses;
        if (!Object.values(g).some(Boolean)) return; // translator unavailable: stop, keep words
        const next = loadVocab().map((e) => (g[e.w] ? { ...e, ...g[e.w]! } : e));
        saveVocab(next);
        setList(next);
      })
      .catch(() => {})
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [list]);

  const shown = useMemo(
    () => list.filter((e) => (filter === "all" || e.mine) && (!q || e.w.includes(q.toLowerCase()) || e.th?.includes(q))),
    [list, q, filter],
  );
  const speak = (w: string) => {
    try {
      const u = new SpeechSynthesisUtterance(w);
      u.lang = "en-US";
      speechSynthesis.speak(u);
    } catch {
      /* no speech */
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="pixel-panel p-4">
        <div className="flex items-center justify-between">
          <div className="font-pixel text-xl text-cyan-300">📖 WORD BOOK</div>
          <span className="text-sm text-white/60">{list.length} words</span>
        </div>
        <p className="mt-1 text-xs text-white/60">Every word from your games, with its Thai meaning. Tap a word to see an example.</p>
        <div className="mt-3 flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="min-w-0 flex-1 border-2 border-cyan-400/50 bg-black/40 px-3 py-2 outline-none focus:border-yellow-300" />
          <button onClick={() => setFilter(filter === "all" ? "mine" : "all")} className="pixel-btn bg-black/40 px-3 text-sm font-bold text-white">
            {filter === "all" ? "All" : "Mine"}
          </button>
        </div>
      </div>
      {list.length === 0 ? (
        <div className="pixel-panel p-6 text-center text-white/70">No words yet. Play a game and the words will show up here.</div>
      ) : (
        <ul className="pixel-panel flex max-h-[60vh] flex-col divide-y divide-white/10 overflow-y-auto p-1">
          {shown.map((e) => (
            <li key={e.w}>
              <button onClick={() => setOpen(open === e.w ? null : e.w)} className="flex w-full items-center gap-3 px-3 py-2 text-left">
                <span className={`font-pixel text-lg ${e.mine ? "text-cyan-200" : "text-fuchsia-200"}`}>{e.w}</span>
                {e.pos && <span className="text-[11px] italic text-white/45">{e.pos}</span>}
                <span className="ml-auto text-right text-base text-yellow-200">{e.th ?? (loading ? "…" : "—")}</span>
              </button>
              {open === e.w && (
                <div className="flex items-start gap-2 px-3 pb-3 text-sm text-white/75">
                  <button onClick={() => speak(e.w)} className="rounded bg-cyan-400/20 px-2 py-0.5 text-cyan-200" aria-label={`Say ${e.w}`}>
                    🔊
                  </button>
                  <span>{e.ex ?? "No example yet."}</span>
                  <span className="ml-auto whitespace-nowrap text-xs text-white/40">seen ×{e.n}</span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-center text-[11px] text-white/40">Cyan = words you played · pink = the golem’s or a friend’s</p>
      <button onClick={onBack} className="text-sm text-white/60 underline">
        ← Back
      </button>
    </div>
  );
}
